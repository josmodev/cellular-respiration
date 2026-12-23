// `reversibleInLecture: false` mot forelesningene. Regelen står i skjemakommentaren til
// feltet (src/model/schema.ts). Studenten avgjorde 20.11.2026 at «piler og bypass teller»:
//
//   Feltet mangler når forelesningen oppgir retningen med ord (på lysbildet eller med ord i
//   en figur), med pil (en figur eller ligning tegner trinnet med enveispil eller dobbeltpil
//   som stemmer med `reversible`), eller som omkjøring (bypass) i glukoneogenesen. ΔG i en
//   tabell alene og lærebøker alene teller ikke. Tegner forelesningen pilen i strid med
//   `reversible`, har reaksjonen feltet. Spriker kildene, går ord og omkjøring foran piler,
//   og blant pilene er det nok at én figur som tegner selve trinnet, stemmer.
//
// Listen SAID_IN_LECTURE under er trinnene uten feltet, med belegget (ord, pil eller
// omkjøring) og stedet. Alle andre reaksjoner skal ha feltet. Listen leses ikke ut av
// notatene, så et notat som er formulert annerledes, slipper ikke gjennom: en ny reaksjon må
// enten få feltet eller føres opp her med belegg og sidetall.
//
// I tillegg kontrolleres notatene mot feltet i den ene retningen der ordlyden er entydig:
// sier notatet at forelesningen ikke oppgir reversibiliteten, skal feltet være satt.
import { describe, expect, test } from 'vitest'
import { loadGraph } from '../src/model/load'
import { buildAreaIndex } from '../src/quiz/areas'
import { generateCards } from '../src/quiz/cards'
import { loadQuiz } from '../src/quiz/load'

const { graph } = loadGraph()

/**
 * Trinnene der forelesningen oppgir retningen, med belegget først: «ord» (sagt med ord),
 * «pil» (enveispil eller dobbeltpil i en figur eller ligning) eller «omkjøring» (bypass i
 * glukoneogenesen). Uten annen forelesning viser sidetallet til forelesningen veien hører til.
 */
const SAID_IN_LECTURE: Record<string, string> = {
  // Glykolyse: teksten for hvert trinn (s. 11–25), og glukoneogenese s. 8 («All the other
  // are reversal reactions from Glycolysis») for trinn 8 og 9.
  hexokinase: 'ord: glykolyse s. 11, «Irreversible»',
  'phosphoglucose-isomerase': 'ord: glykolyse s. 15, «Reversible»',
  pfk1: 'ord: glykolyse s. 16, «Irreversible»',
  aldolase: 'ord: glykolyse s. 18, «Reversible aldol reaction»',
  'triose-phosphate-isomerase': 'ord: glykolyse s. 20, «Reversible»',
  gapdh: 'ord: glykolyse s. 23, «Reversible»',
  'phosphoglycerate-kinase': 'ord: glykolyse s. 24, «Reversible»',
  'phosphoglycerate-mutase':
    'ord: glukoneogenese s. 8, de andre trinnene er reverseringer; likevektspil glykolyse s. 25',
  enolase:
    'ord: glukoneogenese s. 8, de andre trinnene er reverseringer; likevektspil glykolyse s. 25',
  'pyruvate-kinase': 'ord: glykolyse s. 25, «Last reaction is irreversible»',
  'lactate-dehydrogenase': 'pil: glykolyse s. 27 og glukoneogenese s. 6, likevektspil',
  // Pyruvat og sitronsyresyklusen.
  'pyruvate-carrier': 'pil: sitronsyresyklusen s. 8, enveispil',
  'pyruvate-dehydrogenase': 'ord: sitronsyresyklusen s. 10 og 30, «Irreversible»',
  'pyruvate-carboxylase': 'ord: glykolyse s. 28, «An irreversible reaction» i figuren',
  'citrate-synthase': 'pil: sitronsyresyklusen s. 20, enveispil',
  aconitase: 'pil: sitronsyresyklusen s. 21, dobbeltpil',
  'alpha-ketoglutarate-dehydrogenase': 'ord: sitronsyresyklusen s. 23, «Irreversible»',
  'succinyl-coa-synthetase': 'pil: sitronsyresyklusen s. 24, dobbeltpil',
  // Oksidativ fosforylering: ligningene og figurene i forelesningen om elektrontransportkjeden.
  'complex-i': 'pil: elektrontransportkjeden s. 17, enveispil i ligningen',
  'complex-iii': 'pil: elektrontransportkjeden s. 20, enveispil i ligningen',
  'complex-iv': 'pil: elektrontransportkjeden s. 21, enveispil i ligningen',
  'atp-synthase': 'pil: elektrontransportkjeden s. 26, enveispil i ligningen',
  'adp-atp-translocase': 'pil: elektrontransportkjeden s. 30, enveispil',
  'phosphate-translocase': 'pil: elektrontransportkjeden s. 30, enveispil',
  'glycerol-3-phosphate-dehydrogenase-mitochondrial':
    'pil: elektrontransportkjeden s. 32, enveispil',
  ucp1: 'pil: elektrontransportkjeden s. 34, enveispil',
  // Malat-aspartat-skyttelen: «Reversible» om hele skyttelen (elektrontransportkjeden s. 33).
  'malate-dehydrogenase': 'ord: elektrontransportkjeden s. 33, skyttelen «Reversible»',
  'malate-dehydrogenase-cytosolic': 'ord: elektrontransportkjeden s. 33, skyttelen «Reversible»',
  'malate-alpha-ketoglutarate-antiporter':
    'ord: elektrontransportkjeden s. 33, skyttelen «Reversible»',
  'aspartate-aminotransferase-mitochondrial':
    'ord: elektrontransportkjeden s. 33, skyttelen «Reversible»',
  'glutamate-aspartate-antiporter': 'ord: elektrontransportkjeden s. 33, skyttelen «Reversible»',
  'aspartate-aminotransferase-cytosolic':
    'ord: elektrontransportkjeden s. 33, skyttelen «Reversible»',
  // Glukoneogenese: omkjøringene (s. 8) og figurene.
  fbpase1: 'omkjøring: glukoneogenese s. 8',
  'glucose-6-phosphatase': 'omkjøring: glukoneogenese s. 8',
  'pep-export': 'pil: glukoneogenese s. 21, enveispil',
  pfk2: 'pil: glukoneogenese s. 17, enveispil',
  fbpase2: 'pil: glukoneogenese s. 17, enveispil',
  'alanine-aminotransferase': 'pil: glukoneogenese s. 7, likevektspil',
  'glycerol-kinase': 'pil: glukoneogenese s. 6, enveispil',
  // Pentosefosfatveien: fase 1 «Irreversible», fase 2 «Reversible» (s. 8).
  'glucose-6-phosphate-dehydrogenase': 'ord: pentosefosfatveien s. 8, 10 og 11, «irreversible»',
  lactonase: 'ord: pentosefosfatveien s. 8, fase 1 «Irreversible»',
  '6-phosphogluconate-dehydrogenase': 'ord: pentosefosfatveien s. 8, fase 1 «Irreversible»',
  'ribose-5-phosphate-isomerase': 'ord: pentosefosfatveien s. 8, fase 2 «Reversible»',
  'ribulose-5-phosphate-epimerase': 'ord: pentosefosfatveien s. 8, fase 2 «Reversible»',
  'transketolase-1': 'ord: pentosefosfatveien s. 8, fase 2 «Reversible»',
  transaldolase: 'ord: pentosefosfatveien s. 8, fase 2 «Reversible»',
  'transketolase-2': 'ord: pentosefosfatveien s. 8, fase 2 «Reversible»',
  // Glykogen.
  phosphoglucomutase: 'pil: glykogen s. 10 og 15, dobbeltpil',
  'udp-glucose-pyrophosphorylase': 'pil: glykogen s. 11, likevektspil',
  pyrophosphatase: 'pil: glykogen s. 15 og β-oksidasjon s. 10, enveispil',
  'glycogen-synthase': 'ord: glykogen s. 13, «Irreversible reaction»',
  'glycogen-branching': 'pil: glykogen s. 14 og 15, enveispil',
  'glycogen-phosphorylase': 'ord: glykogen s. 17, «Irreversible»',
  'debranching-transferase': 'pil: glykogen s. 18, enveispil',
  'debranching-glucosidase': 'pil: glykogen s. 18, enveispil',
  // β-oksidasjon og ketonlegemer (moduluke 14).
  'acyl-coa-synthetase': 'pil: β-oksidasjon s. 10, dobbeltpil på begge delreaksjonene',
  'acyl-coa-dehydrogenase': 'pil: β-oksidasjon s. 9 og 14, enveispil',
  'acetoacetyl-coa-thiolase': 'pil: β-oksidasjon s. 21 og 22, dobbeltpil',
  'hmg-coa-lyase': 'pil: β-oksidasjon s. 21, enveispil',
  'acetoacetate-decarboxylase': 'pil: β-oksidasjon s. 21, enveispil',
  'beta-hydroxybutyrate-dehydrogenase': 'pil: β-oksidasjon s. 21 og 22, dobbeltpil',
  'beta-ketoacyl-coa-transferase': 'pil: β-oksidasjon s. 22, enveispil',
  // Aminosyrer (moduluke 15).
  'glutamate-dehydrogenase': 'pil: aminosyrer s. 9, piler begge veier',
  'serine-dehydratase': 'pil: aminosyrer s. 10, enveispil',
  'threonine-dehydratase': 'pil: aminosyrer s. 10, enveispil',
  'glutamine-synthetase': 'pil: aminosyrer s. 14, enveispil',
  glutaminase: 'pil: aminosyrer s. 14, enveispil',
  'carbamoyl-phosphate-synthetase-1': 'pil: aminosyrer s. 18 og 19, enveispil',
  'ornithine-transcarbamoylase': 'pil: aminosyrer s. 19, enveispil',
  'citrulline-export': 'pil: aminosyrer s. 19, enveispil',
  'argininosuccinate-synthetase': 'pil: aminosyrer s. 19, enveispil',
  arginase: 'pil: aminosyrer s. 19, enveispil',
  'ornithine-import': 'pil: aminosyrer s. 19, enveispil',
  // Kolesterol (moduluke 15). HMG-CoA: s. 9, «Pathway common to ketogenesis», begge syntasene.
  'acetoacetyl-coa-thiolase-cytosolic': 'pil: kolesterol s. 9, dobbeltpil',
  'hmg-coa-synthase': 'ord: kolesterol s. 9, «HMG-CoA synthase reaction: Irreversible»',
  'hmg-coa-synthase-cytosolic': 'ord: kolesterol s. 9, «HMG-CoA synthase reaction: Irreversible»',
  'hmg-coa-reductase': 'ord: kolesterol s. 11, «Irreversible and regulated»',
  'mevalonate-kinases': 'pil: kolesterol s. 13, enveispil',
  'pyrophosphomevalonate-decarboxylase': 'pil: kolesterol s. 13, enveispil',
  'isopentenyl-pyrophosphate-isomerase': 'pil: kolesterol s. 13, piler begge veier',
  'prenyltransferase-geranyl':
    'ord: kolesterol s. 13, «making the reactions irreversible» i figuren',
  'prenyltransferase-farnesyl':
    'ord: kolesterol s. 13, «making the reactions irreversible» i figuren',
  'squalene-synthase': 'ord: kolesterol s. 13, «making the reactions irreversible» i figuren',
  'squalene-monooxygenase': 'pil: kolesterol s. 13, enveispil',
  'lanosterol-to-cholesterol': 'pil: kolesterol s. 13, enveispiler',
  npc1l1: 'pil: kolesterol s. 7, enveispil',
  acat: 'pil: kolesterol s. 6, enveispil',
  'cholesterol-7-alpha-hydroxylase': 'pil: kolesterol s. 18, enveispil',
  // Nukleotidmetabolismen (moduluke 16). J = Jahnsen, S = Sekulić. Kinasene har dobbeltpil.
  'prpp-synthetase': 'pil: nukleotider J s. 23 og S s. 69, enveispil',
  'glutamine-prpp-amidotransferase': 'pil: nukleotider J s. 25, enveispil',
  'phosphoribosylamine-to-imp': 'pil: nukleotider J s. 25, enveispiler',
  'adenylosuccinate-synthetase': 'pil: nukleotider J s. 27, enveispil',
  'adenylosuccinate-lyase': 'pil: nukleotider J s. 27, enveispil',
  'imp-dehydrogenase': 'pil: nukleotider J s. 27, enveispil',
  'gmp-synthetase': 'pil: nukleotider J s. 27, enveispil',
  'adenylate-kinase': 'pil: nukleotider J s. 28 og S s. 71, dobbeltpil',
  'guanylate-kinase': 'pil: nukleotider J s. 28 og S s. 71, dobbeltpil',
  'ndp-kinase-gdp': 'pil: nukleotider J s. 28 og S s. 71, dobbeltpil',
  'ndp-kinase-cdp': 'pil: nukleotider J s. 28 og S s. 71, dobbeltpil',
  'ndp-kinase-udp': 'pil: nukleotider S s. 75, likevektspil',
  'ump-kinase': 'pil: nukleotider S s. 75, likevektspil',
  'ribonucleotide-reductase': 'pil: nukleotider J s. 30 og S s. 78, enveispil',
  'thioredoxin-reductase': 'pil: nukleotider J s. 30 og S s. 78, enveispil',
  'hgprt-hypoxanthine': 'pil: nukleotider J s. 36 og S s. 72, enveispil',
  'hgprt-guanine': 'pil: nukleotider J s. 36 og S s. 72, enveispil',
  aprt: 'pil: nukleotider J s. 36 og S s. 72, enveispil',
  'adenosine-kinase': 'pil: nukleotider J s. 35, enveispil',
  'amp-deaminase': 'pil: nukleotider J s. 32, enveispil',
  'nucleotidase-amp': 'pil: nukleotider J s. 32 og S s. 83, enveispil',
  'nucleotidase-imp': 'pil: nukleotider J s. 32, enveispil',
  'nucleotidase-gmp': 'pil: nukleotider J s. 32 og S s. 83, enveispil',
  'adenosine-deaminase': 'pil: nukleotider J s. 32 og S s. 83, enveispil',
  'pnp-inosine': 'pil: nukleotider J s. 32 og S s. 83, enveispil',
  'pnp-guanosine': 'pil: nukleotider J s. 32 og S s. 83, enveispil',
  guanase: 'pil: nukleotider J s. 32 og S s. 83, enveispil',
  'xanthine-oxidase-hypoxanthine': 'pil: nukleotider J s. 32 og S s. 83, enveispil',
  'xanthine-oxidase-xanthine': 'pil: nukleotider J s. 32 og S s. 83, enveispil',
  'carbamoyl-phosphate-synthetase-2': 'pil: nukleotider J s. 45, enveispil',
  'aspartate-transcarbamoylase': 'pil: nukleotider J s. 45, enveispil',
  dihydroorotase: 'pil: nukleotider J s. 45, enveispil',
  'dihydroorotate-dehydrogenase': 'pil: nukleotider J s. 45, enveispil',
  'orotate-phosphoribosyltransferase': 'pil: nukleotider J s. 45 og S s. 74, enveispil',
  'omp-decarboxylase': 'pil: nukleotider J s. 45 og S s. 74, enveispil',
  'ctp-synthetase': 'pil: nukleotider J s. 47 og S s. 75, enveispil',
  'thymidylate-synthase': 'pil: nukleotider J s. 48 og S s. 79, enveispil',
  'dihydrofolate-reductase': 'pil: nukleotider J s. 48, enveispil (J s. 49 har dobbeltpil)',
  // Fettsyresyntesen (moduluke 15, forelesningen om fettsyrer og fettsyresyntese).
  'citrate-export': 'pil: fettsyresyntese og lipidmetabolisme s. 3, dobbeltpil i oversiktsfiguren',
  'atp-citrate-lyase': 'pil: fettsyresyntese s. 16, enveispil i ligningen',
  'acetyl-coa-carboxylase': 'ord: fettsyresyntese s. 10, «Irreversible»',
  'fatty-acid-synthase-priming': 'pil: fettsyresyntese s. 13, enveispil',
  'fatty-acid-synthase-elongation': 'pil: fettsyresyntese s. 12 og 13, enveispiler',
  'fatty-acid-synthase-release': 'pil: fettsyresyntese s. 14, enveispil',
  // Lipidsyntese og lipolyse (moduluke 15).
  'glycerol-3-phosphate-acyltransferase': 'pil: lipidmetabolisme s. 9, enveispil',
  'lysophosphatidic-acid-acyltransferase': 'pil: lipidmetabolisme s. 9, enveispil',
  'phosphatidic-acid-phosphatase': 'pil: lipidmetabolisme s. 9, enveispil',
  'diacylglycerol-acyltransferase': 'pil: lipidmetabolisme s. 9, enveispil',
  'adipose-triglyceride-lipase': 'pil: lipidmetabolisme s. 13, enveispil',
  'hormone-sensitive-lipase': 'pil: lipidmetabolisme s. 13, enveispil',
  'monoacylglycerol-lipase': 'pil: lipidmetabolisme s. 13, enveispil',
  'cdp-diacylglycerol-synthase': 'pil: lipidmetabolisme s. 19, enveispil',
  'phosphatidylserine-synthase': 'pil: lipidmetabolisme s. 19, enveispil',
  'phosphatidylserine-decarboxylase': 'pil: lipidmetabolisme s. 20, enveispil',
  'phosphatidylethanolamine-n-methyltransferase': 'pil: lipidmetabolisme s. 20, enveispil',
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

  test('listen peker bare på reaksjoner som finnes, og hver linje har belegg og sted', () => {
    for (const [id, where] of Object.entries(SAID_IN_LECTURE)) {
      expect(graph.reactions.has(id), id).toBe(true)
      expect(where, id).toMatch(/^(?:ord|pil|omkjøring): /u)
      expect(where, id).toMatch(/s\. \d/u)
    }
  })

  test('notatet til et trinn med pil eller omkjøring som belegg sier det', () => {
    const silent = Object.entries(SAID_IN_LECTURE)
      .filter(([, where]) => !where.startsWith('ord:'))
      .filter(([id]) => {
        const note = graph.reactions.get(id)?.review.note ?? ''
        return !/pil|omkjøring/iu.test(note)
      })
      .map(([id]) => id)
    expect(silent).toEqual([])
  })

  test('notatet til en reaksjon med feltet sier hva retningen bygger på', () => {
    const silent = reactions
      .filter((reaction) => reaction.reversibleInLecture === false)
      // Et prosesstrinn har merket «prosess» og sier ingenting om reversibilitet.
      .filter((reaction) => !reaction.flags.includes('process'))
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
    // Sitratsyntase: enveispil (s. 20). Isocitratdehydrogenase: figuren har likevektspiler (s. 22),
    // i strid med innholdet, og det irreversible bygger bare på ΔG i tabellen. α-KGDH:
    // «Irreversible» (s. 23).
    expect(line(/^sitratsyntase/iu)).not.toMatch(/ikke fra forelesning/u)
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
