// Reisen som tilstand (src/store/journey.svelte.ts), kjørt med Sveltes kjøretid for
// nettleseren. Hele ruten gås gjennom lageret, slik knappene og tastene gjør, og tallene
// skal stemme med tabellen i INTEGRATION.md 7.2.
import { describe, expect, test } from 'vitest'
import { loadJourneys } from '../src/model/journey'
import { loadGraph } from '../src/model/load'
import { JOURNEY_STORAGE_KEY, type JourneyStorage, JourneyStore } from '../src/store/journey.svelte'
import type { JourneyQuery } from '../src/store/route'

const { graph } = loadGraph()
const { journeys } = loadJourneys(graph)

function memoryStorage(initial: Record<string, string> = {}): JourneyStorage & {
  data: Map<string, string>
} {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
  }
}

/** Et lager med posisjonen i en vanlig $state i stedet for adressen. */
function makeStore(storage = memoryStorage(), start: JourneyQuery | null = null) {
  let position = $state<JourneyQuery | null>(start)
  const store = new JourneyStore({
    read: () => position,
    write: (next) => (position = next),
    storage,
  })
  store.attach(graph, journeys)
  return { store, storage, position: () => position }
}

const totals = (store: JourneyStore) => store.stepRun?.totals

describe('reisen gjennom lageret', () => {
  test('hele ruten med Neste: tallene i tabellen i 7.2, og 30 til slutt', () => {
    const { store, position } = makeStore()
    expect(store.active).toBe(false)
    store.start('glucose')
    expect(store.active).toBe(true)
    expect(store.stepId).toBe('start')
    expect(position()).toEqual({ id: 'glucose', step: 'start', choices: {} })

    const seen = new Map<string, Record<string, number>>()
    let guard = 0
    while (store.index < store.route.length - 1 && guard++ < 100) {
      seen.set(store.stepId!, { ...totals(store)! })
      store.next()
    }
    seen.set(store.stepId!, { ...totals(store)! })

    expect(seen.get('pfk1')).toEqual({ atp: -2, nadh: 0, fadh2: 0, co2: 0 })
    expect(seen.get('pyruvate-kinase')).toEqual({ atp: 2, nadh: 2, fadh2: 0, co2: 0 })
    expect(seen.get('pyruvate-dehydrogenase')).toEqual({ atp: 2, nadh: 4, fadh2: 0, co2: 2 })
    expect(seen.get('malate-dehydrogenase')).toEqual({ atp: 4, nadh: 10, fadh2: 2, co2: 6 })
    expect(seen.get('sum-aerobic')).toEqual({ atp: 30, nadh: 0, fadh2: 0, co2: 6 })
    // «Neste» ved valgene bekreftet forhåndsvalgene
    expect(store.choices).toEqual({ oxygen: 'aerobic', shuttle: 'g3p' })
    expect(store.stepId).toBe('sum-aerobic')
    expect(store.index).toBe(store.route.length - 1)
    // ringen gås én gang, med × 2
    expect(store.route.filter((entry) => entry.id === 'citrate-synthase')).toHaveLength(1)
    expect(store.result.steps.find((s) => s.entry.id === 'citrate-synthase')?.times).toBe(2)
  })

  test('bytt skyttel ved slutten: 32, og tilbake: 30', () => {
    const { store } = makeStore()
    store.start('glucose')
    store.go(store.route.length - 1)
    expect(store.result.totals.atp).toBe(30)
    store.switchTo('shuttle', 'ma')
    expect(store.stepId).toBe('sum-aerobic')
    expect(store.result.totals).toEqual({ atp: 32, nadh: 0, fadh2: 0, co2: 6 })
    store.switchTo('shuttle', 'g3p')
    expect(store.result.totals.atp).toBe(30)
  })

  test('uten oksygen: valget gjøres ved pyruvat, ruten og regnskapet regnes om, 2 til slutt', () => {
    const { store } = makeStore()
    store.start('glucose')
    expect(store.goTo('oxygen')).toBe(true)
    expect(store.optionOf('oxygen')).toBe('aerobic')
    expect(store.made('oxygen')).toBe(false)
    store.choose('oxygen', 'anaerobic')
    expect(store.stepId).toBe('lactate-dehydrogenase')
    store.next()
    expect(store.stepId).toBe('sum-anaerobic')
    expect(totals(store)).toEqual({ atp: 2, nadh: 0, fadh2: 0, co2: 0 })
    expect(store.index).toBe(store.route.length - 1)
    // tilbake og velg på nytt: ruten er den med oksygen igjen
    store.goTo('oxygen')
    store.choose('oxygen', 'aerobic', false)
    expect(store.stepId).toBe('oxygen')
    expect(store.route.at(-1)?.id).toBe('sum-aerobic')
  })

  test('et nytt steg regner ikke ruten og regnskapet om, et nytt valg gjør det', () => {
    const { store } = makeStore()
    store.start('glucose')
    store.go(3)
    const before = { choices: store.choices, route: store.route, result: store.result }
    store.next()
    expect(store.index).toBe(4)
    expect(store.choices).toBe(before.choices)
    expect(store.route).toBe(before.route)
    expect(store.result).toBe(before.result)
    store.goTo('oxygen')
    store.choose('oxygen', 'anaerobic')
    expect(store.choices).not.toBe(before.choices)
    expect(store.route).not.toBe(before.route)
  })

  test('Forrige, Home/End og etappene (1–9)', () => {
    const { store } = makeStore()
    store.start('glucose')
    store.prev()
    expect(store.index).toBe(0)
    store.go(4)
    store.prev()
    expect(store.index).toBe(3)
    store.goToSegment(3)
    expect(store.stepId).toBe('gapdh')
    // Tallene følger tallene i tidslinjen: veivalget (Y) har ikke tall, så 4 er etappen etter.
    store.goToSegment(4)
    expect(store.stepId).toBe('pyruvate-carrier')
    expect(store.segments.find((s) => s.number === 4)?.start).toBe(store.index)
    store.goToSegment(42)
    expect(store.stepId).toBe('pyruvate-carrier')
    store.go(999)
    expect(store.index).toBe(store.route.length - 1)
  })

  test('ukjent trinn gir første, valg reisen ikke har fjernes, ukjent reise er ingen reise', () => {
    const odd = makeStore(memoryStorage(), {
      id: 'glucose',
      step: 'finnes-ikke',
      choices: { oxygen: 'nope', tull: 'x', shuttle: 'ma' },
    })
    expect(odd.store.stepId).toBe('start')
    expect(odd.store.choices).toEqual({ shuttle: 'ma' })
    odd.store.normalize()
    expect(odd.position()).toEqual({ id: 'glucose', step: 'start', choices: { shuttle: 'ma' } })

    const unknown = makeStore(memoryStorage(), { id: 'ingen', step: null, choices: {} })
    expect(unknown.store.active).toBe(false)
    unknown.store.normalize()
    expect(unknown.position()).toBeNull()
  })

  test('forlat og fortsett: trinn og valg huskes i lagringen', () => {
    const { store, storage, position } = makeStore()
    store.start('glucose')
    store.goTo('oxygen')
    store.choose('oxygen', 'aerobic')
    store.leave()
    expect(position()).toBeNull()
    expect(store.active).toBe(false)
    expect(store.left).toBe(true)
    expect(JSON.parse(storage.data.get(JOURNEY_STORAGE_KEY)!)).toEqual({
      id: 'glucose',
      step: 'pyruvate-carrier',
      choices: { oxygen: 'aerobic' },
    })
    expect(store.savedStepNumber('glucose')).toBe(14)
    store.resume()
    expect(store.left).toBe(false)
    expect(store.stepId).toBe('pyruvate-carrier')
    expect(store.choices).toEqual({ oxygen: 'aerobic' })

    // en ny økt leser det lagrede
    const next = makeStore(memoryStorage(Object.fromEntries(storage.data)))
    expect(next.store.saved?.step).toBe('pyruvate-carrier')
    expect(next.store.savedStepNumber('glucose')).toBe(14)
    next.store.resume('glucose')
    expect(next.store.stepId).toBe('pyruvate-carrier')
  })

  test('en reise åpnet fra en lenke huskes også når den forlates', () => {
    const { store, storage } = makeStore(memoryStorage(), {
      id: 'glucose',
      step: 'gapdh',
      choices: {},
    })
    expect(store.saved).toBeNull()
    store.leave()
    expect(store.saved).toEqual({ id: 'glucose', step: 'gapdh', choices: {} })
    expect(storage.data.has(JOURNEY_STORAGE_KEY)).toBe(true)
    expect(store.savedStepNumber('glucose')).toBe(8)
  })

  test('ødelagt eller manglende lagring: ingenting å fortsette fra, og ingen feil', () => {
    const broken = makeStore(memoryStorage({ [JOURNEY_STORAGE_KEY]: '{ikke json' }))
    expect(broken.store.saved).toBeNull()
    const throwing: JourneyStorage = {
      getItem: () => {
        throw new Error('blokkert')
      },
      setItem: () => {
        throw new Error('blokkert')
      },
    }
    const { store } = makeStore(throwing as ReturnType<typeof memoryStorage>)
    store.start('glucose')
    store.next()
    expect(store.stepId).toBe('glut')
    // «Fortsett» uten noe lagret starter fra begynnelsen
    const fresh = makeStore()
    fresh.store.resume('glucose')
    expect(fresh.store.stepId).toBe('start')
  })

  test('det kartet trenger: reaksjonen og veien til trinnet', () => {
    const { store } = makeStore()
    store.start('glucose')
    store.goTo('pfk1')
    expect(store.reaction).toBe('pfk1')
    expect(store.pathway).toBe('glycolysis')
    store.goTo('oxygen')
    expect(store.reaction).toBeNull()
    store.next()
    store.goTo('complex-ii')
    expect(store.reaction).toBe('complex-ii')
    expect(store.pathway).toBe('oxphos-succinate')
  })
})
