// Tester for eksamenssettene (content/questions/sets.yaml, SPEC 4.3 og 6.1): skjemaet,
// valideringen, at det ekte innholdet leses, og at koden faller tilbake når et tall mangler.
import { describe, expect, test } from 'vitest'
import { loadCatalog } from '../src/quiz/catalog'
import { loadQuiz, parseQuiz } from '../src/quiz/load'
import { formatProblem } from '../src/model/problem'
import { findSet, minutesPerPoint, setWeights } from '../src/quiz/sets'

const AREAS = [
  '- id: area-one',
  '  name: { nb: Første område, en: First area }',
  '  moduleWeek: 13',
  '  pathways: [main-way]',
  '  review: { status: draft }',
].join('\n')

function problemsFor(sets: string): string[] {
  const files = { 'content/questions/areas.yaml': AREAS, 'content/questions/sets.yaml': sets }
  return parseQuiz(files).problems.map(formatProblem)
}

const VALID = [
  'examFormat: { minutes: 120, totalPoints: 40, source: Et oppdiktet format }',
  'sets:',
  '  - { id: all-repeated, name: Alle, filter: { kind: repeated } }',
  '  - id: mixed',
  '    name: Blandet',
  '    filter: { kind: pensum }',
  '    targetPoints: 10',
  '    weights:',
  '      source: Oppdiktet',
  '      caveat: Bare en test',
  '      areas: [{ area: area-one, points: 3, theme: et tema }]',
  'review: { status: draft }',
].join('\n')

describe('eksamenssettene: validering', () => {
  test('et gyldig sett gir ingen feil og leses inn', () => {
    expect(problemsFor(VALID)).toEqual([])
    const files = { 'content/questions/areas.yaml': AREAS, 'content/questions/sets.yaml': VALID }
    const sets = parseQuiz(files).content.sets
    expect(sets?.sets.map((rule) => rule.id)).toEqual(['all-repeated', 'mixed'])
  })

  test('ukjent område, dobbel vekt og dobbel id meldes', () => {
    const broken = VALID.replace(
      'areas: [{ area: area-one, points: 3, theme: et tema }]',
      'areas: [{ area: area-nope, points: 3, theme: et tema }, { area: area-nope, points: 1, theme: igjen }]',
    ).replace('id: mixed', 'id: all-repeated')
    const found = problemsFor(broken).join('\n')
    expect(found).toContain('området «area-nope» finnes ikke')
    expect(found).toContain('området «area-nope» har to vekter')
    expect(found).toContain('settet «all-repeated» står to ganger')
  })

  test('vekter bare på et sett som trekker på tvers av temaene', () => {
    const wrong = VALID.replace(
      'filter: { kind: pensum }',
      'filter: { kind: module-week, week: 13 }',
    )
    expect(problemsFor(wrong).join('\n')).toContain(
      'weights gjelder bare et sett med filter «pensum»',
    )
  })

  test('skjemaet: ukjent nøkkel, ukjent filter, uke utenfor blokken og feil rot meldes', () => {
    expect(problemsFor(VALID.replace('targetPoints: 10', 'target: 10')).join('\n')).toContain(
      'target',
    )
    expect(problemsFor(VALID.replace('kind: repeated', 'kind: random')).join('\n')).toContain(
      'filter',
    )
    const late = VALID.replace(
      'filter: { kind: pensum }',
      'filter: { kind: module-week, week: 47 }',
    )
    expect(problemsFor(late).join('\n')).toContain('moduluke må være 30 eller tidligere')
    expect(problemsFor('- id: a-list').join('\n')).toContain('et oppslag')
    expect(problemsFor(VALID.replace('review: { status: draft }', '')).join('\n')).toContain(
      'review',
    )
  })

  test('«uke N» uten «modul» foran meldes også her', () => {
    const bare = VALID.replace('caveat: Bare en test', 'caveat: Usikkert for uke 13')
    expect(problemsFor(bare).join('\n')).toContain('skriv «moduluke N»')
  })
})

describe('eksamenssettene: oppslag og reserve', () => {
  test('minutter per vekttall regnes av formatet, ellers null', () => {
    expect(minutesPerPoint({ examFormat: { minutes: 120, totalPoints: 40, source: 'x' } })).toBe(3)
    expect(minutesPerPoint({})).toBeNull()
    expect(minutesPerPoint(null)).toBeNull()
  })

  test('vektene blir andeler som summerer til 1; uten vekter trekkes det jevnt (null)', () => {
    const weights = {
      source: 'x',
      caveat: 'y',
      unplaced: [],
      areas: [
        { area: 'area-a', points: 3, theme: 'a' },
        { area: 'area-b', points: 1, theme: 'b' },
      ],
    }
    const shares = setWeights({ weights })
    expect(shares?.get('area-a')).toBe(0.75)
    expect(shares?.get('area-b')).toBe(0.25)
    expect(shares?.has('area-c')).toBe(false)
    expect(setWeights({})).toBeNull()
  })
})

describe('eksamenssettene: det ekte innholdet', () => {
  const { content, problems } = loadQuiz()
  const sets = content.sets

  test('sets.yaml leses uten feil og står som utkast', () => {
    expect(problems.map(formatProblem)).toEqual([])
    expect(sets).not.toBeNull()
    expect(sets?.review.status).toBe('draft')
  })

  test('katalogen har settene, og formatet gir tid per vekttall', () => {
    expect(loadCatalog().sets).toBe(sets)
    const format = sets?.examFormat
    expect(format?.source).toBeTruthy()
    expect(minutesPerPoint(sets ?? null)).toBeGreaterThan(0)
  })

  test('settene fra SPEC 4.3 finnes, og Metabolismedelen har vekter med forbehold', () => {
    expect(findSet(sets ?? null, 'repeated')?.filter.kind).toBe('repeated')
    for (const week of [13, 14, 15]) {
      const rule = findSet(sets ?? null, `module-week-${week}`)
      expect(rule?.filter).toEqual({ kind: 'module-week', week })
    }
    const metabolism = findSet(sets ?? null, 'metabolism')
    expect(metabolism?.filter.kind).toBe('pensum')
    expect(metabolism?.weights?.caveat).toMatch(/anslag/)
    const areaIds = new Set(content.areas.map((area) => area.id))
    for (const weight of metabolism?.weights?.areas ?? []) {
      expect(areaIds.has(weight.area), weight.area).toBe(true)
    }
  })
})
