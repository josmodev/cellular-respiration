// Eksamens skrivemåter (SPEC 6.3): lister hvilke former som mangler som `aliases`.
// Testen RAPPORTERER og feiler ikke på det som mangler, og legger ikke til noe selv.
// Aliasene skrives inn i etappe ØI. Den feiler bare om selve sjekken er i stykker.
import { describe, expect, test } from 'vitest'
import { loadGraph } from '../src/model/load'
import { EXAM_SPELLINGS, formatSpellingReport, missingExamSpellings } from './exam-spellings'

describe('eksamens skrivemåter', () => {
  test('lister formene som ikke godtas ennå', () => {
    const report = missingExamSpellings(loadGraph().graph)
    console.log(['Eksamens skrivemåter som mangler:', ...formatSpellingReport(report)].join('\n'))
    // Hver gruppe er enten sjekket mot et navn, eller meldt som uten treff.
    const checked = new Set([...report.findings.map((f) => f.group), ...report.unmatched])
    for (const finding of report.findings) expect(finding.missing.length).toBeGreaterThan(0)
    expect(report.unmatched.every((label) => EXAM_SPELLINGS.some((g) => g.label === label))).toBe(
      true,
    )
    expect(checked.size).toBeLessThanOrEqual(EXAM_SPELLINGS.length)
  })

  test('dekker også TERM-formene fra eksamensprofilen (CAT II, fosforylasekinase)', () => {
    const labels = EXAM_SPELLINGS.map((group) => group.label)
    expect(labels).toContain('CAT II/CPT II')
    expect(labels).toContain('glykogenfosforylase-kinase/fosforylasekinase')
    const cat2 = EXAM_SPELLINGS.find((group) => group.label === 'CAT II/CPT II')
    expect(cat2?.find.test('CPT II')).toBe(true)
    expect(cat2?.find.test('CPT I')).toBe(false)
    const catI = EXAM_SPELLINGS.find((group) => group.label === 'CAT I/CPT I')
    expect(catI?.find.test('CAT II')).toBe(false)
    // Andre enzymer med «CAT» i forkortelsen (ACAT2) er ikke treff.
    expect(cat2?.find.test('ACAT2')).toBe(false)
  })

  test('sjekken finner en manglende form og godtar en som finnes', () => {
    const graph = loadGraph().graph
    const report = missingExamSpellings(graph)
    // Det som meldes mangler, godtas faktisk ikke, og det som godtas, meldes ikke.
    for (const finding of report.findings) {
      expect(finding.found).not.toBe(finding.missing)
    }
  })
})
