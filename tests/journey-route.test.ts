// Reisen i adressen til kartet: ?reise=glucose&steg=pfk1&valg=oxygen:aerobic,shuttle:g3p
import { describe, expect, test } from 'vitest'
import {
  formatChoiceParam,
  formatChoices,
  type JourneyQuery,
  hasJourneyQuery,
  journeyQueryFor,
  parseJourneyQuery,
  sameJourneyQuery,
  withFamilyQuery,
  withFocusQuery,
  withJourneyQuery,
  withWeekQuery,
} from '../src/store/route'

const AT_PFK1: JourneyQuery = {
  id: 'glucose',
  step: 'pfk1',
  choices: { oxygen: 'aerobic', shuttle: 'g3p' },
}

describe('reisen i adressen', () => {
  test('skrives lesbart, sist, og med valgene i rekkefølge', () => {
    expect(withJourneyQuery('#/kart', AT_PFK1)).toBe(
      '#/kart?reise=glucose&steg=pfk1&valg=oxygen:aerobic,shuttle:g3p',
    )
    expect(withJourneyQuery('#/kart?moduluke=14', { id: 'glucose', step: null, choices: {} })).toBe(
      '#/kart?moduluke=14&reise=glucose',
    )
    expect(withJourneyQuery('', AT_PFK1)).toBe(
      '#/kart?reise=glucose&steg=pfk1&valg=oxygen:aerobic,shuttle:g3p',
    )
  })

  test('rundtur: det som skrives, leses tilbake likt', () => {
    const positions: JourneyQuery[] = [
      AT_PFK1,
      { id: 'glucose', step: 'start', choices: {} },
      { id: 'glucose', step: 'sum-anaerobic', choices: { oxygen: 'anaerobic' } },
    ]
    for (const position of positions) {
      const hash = withJourneyQuery('#/kart?moduluke=13&tema=lipid', position)
      expect(parseJourneyQuery(hash)).toEqual(position)
      expect(sameJourneyQuery(parseJourneyQuery(hash), position)).toBe(true)
    }
  })

  test('de andre parametrene beholdes, og skrives ikke om med %3A og %2C', () => {
    const hash = withJourneyQuery('#/r/pfk1?moduluke=14&fokus=glycolysis', AT_PFK1)
    expect(hash).toBe(
      '#/r/pfk1?moduluke=14&fokus=glycolysis&reise=glucose&steg=pfk1&valg=oxygen:aerobic,shuttle:g3p',
    )
    // de andre parametrene kan endres etterpå uten at valgene blir kodet
    expect(withFocusQuery(hash, null)).toBe(
      '#/r/pfk1?moduluke=14&reise=glucose&steg=pfk1&valg=oxygen:aerobic,shuttle:g3p',
    )
    expect(withWeekQuery(hash, null)).not.toContain('%3A')
    expect(withFamilyQuery(hash, 'carb')).not.toContain('%2C')
    expect(withJourneyQuery(hash, null)).toBe('#/r/pfk1?moduluke=14&fokus=glycolysis')
  })

  test('kodet adresse leses også', () => {
    expect(
      parseJourneyQuery('#/kart?reise=glucose&steg=pfk1&valg=oxygen%3Aaerobic%2Cshuttle%3Ag3p'),
    ).toEqual(AT_PFK1)
  })

  test('ugyldig: ingen reise uten id, ukjent form på trinn gir første, rare valg hoppes over', () => {
    expect(parseJourneyQuery('#/kart')).toBeNull()
    expect(parseJourneyQuery('#/kart?reise=Glukose!')).toBeNull()
    expect(hasJourneyQuery('#/kart?reise=Glukose!')).toBe(true)
    expect(parseJourneyQuery('#/kart?reise=glucose&steg=PFK 1')).toEqual({
      id: 'glucose',
      step: null,
      choices: {},
    })
    expect(
      parseJourneyQuery('#/kart?reise=glucose&valg=oxygen:aerobic,tull,a:b:c,:x,shuttle:ma')
        ?.choices,
    ).toEqual({ oxygen: 'aerobic', shuttle: 'ma' })
  })

  test('bare kartet har reisen: banearket får den ikke', () => {
    const hash = '#/ark/glycolysis?reise=glucose&steg=pfk1'
    expect(journeyQueryFor(hash, { view: 'sheet', pathway: 'glycolysis' }, AT_PFK1)).toBe(
      '#/ark/glycolysis',
    )
    expect(journeyQueryFor('#/kart', { view: 'map', reaction: null }, AT_PFK1)).toBe(
      withJourneyQuery('#/kart', AT_PFK1),
    )
    expect(formatChoices({})).toBe('')
  })

  test('brytere og «Spør meg først»: i valg og spor=1, rundtur og sammenligning', () => {
    const stepped: JourneyQuery = {
      id: 'glucose',
      step: 'shuttle-run/malate-dehydrogenase-cytosolic',
      choices: { oxygen: 'aerobic', shuttle: 'ma' },
      expand: ['shuttle-steps'],
      recall: true,
    }
    const hash = withJourneyQuery('#/kart?moduluke=14', stepped)
    expect(hash).toBe(
      '#/kart?moduluke=14&reise=glucose&steg=shuttle-run/malate-dehydrogenase-cytosolic&valg=oxygen:aerobic,shuttle:ma,shuttle-steps&spor=1',
    )
    expect(parseJourneyQuery(hash)).toEqual(stepped)
    expect(sameJourneyQuery(parseJourneyQuery(hash), stepped)).toBe(true)
    // Kodet skråstrek leses også.
    expect(
      parseJourneyQuery('#/kart?reise=glucose&steg=shuttle-run%2Fmalate-dehydrogenase-cytosolic')
        ?.step,
    ).toBe('shuttle-run/malate-dehydrogenase-cytosolic')
    // Av: står ikke i adressen.
    expect(withJourneyQuery('#/kart', { ...AT_PFK1, expand: [], recall: false })).toBe(
      withJourneyQuery('#/kart', AT_PFK1),
    )
    expect(sameJourneyQuery(AT_PFK1, { ...AT_PFK1, recall: true })).toBe(false)
    expect(sameJourneyQuery(AT_PFK1, { ...AT_PFK1, expand: ['shuttle-steps'] })).toBe(false)
    expect(sameJourneyQuery(AT_PFK1, { ...AT_PFK1, expand: [], recall: false })).toBe(true)
    // Bare spor=1 er «Spør meg først»; trinn med to skråstreker eller rare tegn gir første.
    expect(parseJourneyQuery('#/kart?reise=glucose&spor=ja')?.recall).toBeUndefined()
    expect(parseJourneyQuery('#/kart?reise=glucose&steg=a/b/c')?.step).toBeNull()
    expect(parseJourneyQuery('#/kart?reise=glucose&steg=a/B')?.step).toBeNull()
    expect(formatChoiceParam({ oxygen: 'aerobic' }, ['shuttle-steps'])).toBe(
      'oxygen:aerobic,shuttle-steps',
    )
    expect(formatChoiceParam({}, ['shuttle-steps'])).toBe('shuttle-steps')
  })
})
