// Utskriften av trappen og kjernen (SPEC 8, etappe Ø0). Testen lager alltid utskriften,
// så den ikke kan gå i stykker uten at det merkes. Filen skrives bare når
// `STAIR_PRINT_OUT` er satt:
//
//   STAIR_PRINT_OUT=/sti/til/kjerne.md npm run stair:print
//
// Uten variabelen skrives utskriften til konsollen når `npm run stair:print` kjøres
// (STAIR_PRINT=1), og ellers ingenting.
import { writeFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { loadGraph } from '../src/model/load'
import { loadCatalog } from '../src/quiz/catalog'
import { buildStairs } from '../src/quiz/stair'
import { formatStairReport } from '../src/quiz/stairReport'
import { formatSpellingReport, missingExamSpellings } from './exam-spellings'

test('utskriften av trappen lages for alle temaer', () => {
  const graph = loadGraph().graph
  const catalog = loadCatalog()
  const stairs = buildStairs(graph, catalog, null)
  const byWeek = catalog.weeks.map((week) => buildStairs(graph, catalog, week))
  const appendix = [
    '## Eksamens skrivemåter som mangler',
    '',
    'Formene eksamensprofilen ber om at godtas (SPEC 6.3). Listen legger ikke til noe; aliasene skrives inn i etappe ØI.',
    '',
    ...formatSpellingReport(missingExamSpellings(graph)),
  ]
  const actual = formatStairReport(graph, catalog, stairs, appendix, byWeek)
  // Avsnittene kontrolleres på trappen uten eksamensnivåer, som har alle slags innslag.
  const unlevelled = { ...catalog, depth: null }
  const text = formatStairReport(
    graph,
    unlevelled,
    buildStairs(graph, unlevelled, null),
    appendix,
    catalog.weeks.map((week) => buildStairs(graph, unlevelled, week)),
  )
  expect(actual).not.toMatch(/undefined|NaN/)
  for (const stair of stairs.areas) expect(text).toContain(`## ${stair.area.name.nb} (moduluke`)
  expect(text).not.toMatch(/undefined|NaN/)
  // «Trinn» er trappens trinn; reaksjonene heter reaksjonstrinn (biokjemi m2).
  expect(text).toContain('### Kjernen: reaksjonstrinn (')
  expect(text).not.toContain('### Kjernen: trinn (')
  // «Irreversibelt» sies aldri uten forbeholdet om at det er innholdets føring (biokjemi M1).
  expect(text).not.toMatch(/\| irreversibelt|; irreversibelt/)
  // Når innslaget blir kjerne, og kjernen per moduluke (biokjemi M2).
  expect(text).toContain('| Kjerne fra |')
  expect(text).toContain('## Kjernen per «Pensum hittil»')
  for (const week of catalog.weeks) expect(text).toContain(`Til og med moduluke ${week}`)

  // Gjennomgangen av kjerne.md (funn 2, 3, 5–8).
  const section = (name: string): string => {
    const start = text.indexOf(`## ${name} (moduluke`)
    const end = text.indexOf('\n## ', start + 1)
    return text.slice(start, end)
  }
  const fat = section('Fettsyrenedbrytning og ketonlegemer')
  const ppp = section('Pentosefosfatveien')
  // 2: trinn som bare er kjerne fordi de er ført som énveis, listes for seg.
  expect(fat).toMatch(/Kjerne bare fordi trinnet er ført som énveis \(\d+\): [^\n]*HMG-CoA-lyase/)
  expect(ppp).toMatch(/Kjerne bare fordi trinnet er ført som énveis \(\d+\): [^\n]*[Ll]aktonase/)
  // 3: stoffer spørsmålene lenker til som ikke er stasjon på veien.
  expect(ppp).toMatch(/Stoffer spørsmålene lenker til som ikke er stasjon på veien[^\n]*NADPH/)
  expect(fat).toMatch(
    /Stoffer spørsmålene lenker til som ikke er stasjon på veien[^\n]*[Mm]alonyl-CoA/,
  )
  // 5: «hele veien» nevner ikke stoffer som er kjerne og teller i et annet tema uten å si det.
  const optional = ppp.slice(ppp.indexOf('### Hele veien'))
  expect(optional).toMatch(/[Ff]ruktose-6-fosfat[^;]*\(kjerne i Glykolysen, teller der\)/)
  // 6: indirekte regulering står som indirekte.
  expect(fat).toMatch(/AMP aktiverer indirekte \(via malonyl-CoA\)/)
  // 7: kjerneenzymer uten kartoppgave sies fra om.
  expect(fat).toMatch(/Kjerneenzymer uten kartoppgave i pensum \(\d+\): [^\n]*transferase/)
  // 8: de to listene med nøkkelspørsmål sier hvilket pensum de gjelder.
  const glycolysis = section('Glykolysen')
  expect(glycolysis).toContain('**Nøkkelspørsmål med alt pensum (trinn 4):**')
  expect(glycolysis).toContain('Nøkkelspørsmål med pensum til og med moduluke 13:')
  expect(text).toContain('## Dette må du ta stilling til')
  // Grunnen i ord først, id-en sist.
  expect(text).not.toMatch(/lenket fra spørsmål `q-/)

  const out = import.meta.env.STAIR_PRINT_OUT as string | undefined
  if (out) writeFileSync(out, `${actual}\n`, 'utf8')
  else if (import.meta.env.STAIR_PRINT) console.log(actual)
})
