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
  const text = formatStairReport(graph, catalog, stairs, appendix, byWeek)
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

  const out = import.meta.env.STAIR_PRINT_OUT as string | undefined
  if (out) writeFileSync(out, `${text}\n`, 'utf8')
  else if (import.meta.env.STAIR_PRINT) console.log(text)
})
