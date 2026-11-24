// Reisen som tilstand (src/store/journey.svelte.ts), kjørt med Sveltes kjøretid for
// nettleseren. Hele ruten gås gjennom lageret, slik knappene og tastene gjør, og tallene
// skal stemme med tabellen i INTEGRATION.md 7.2.
import { describe, expect, test } from 'vitest'
import { loadJourneys } from '../src/model/journey'
import { loadGraph } from '../src/model/load'
import {
  JOURNEY_STORAGE_KEY,
  type JourneyStorage,
  JourneyStore,
  journeyStorageKey,
} from '../src/store/journey.svelte'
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

  test('× på merket: merket forsvinner, men trinnet huskes og kan tas opp igjen', () => {
    const { store, storage } = makeStore()
    store.start('glucose')
    store.goTo('gapdh')
    store.leave()
    expect(store.left).toBe(true)
    store.dismiss()
    expect(store.left).toBe(false)
    expect(store.saved?.step).toBe('gapdh')
    expect(JSON.parse(storage.data.get(journeyStorageKey('glucose'))!).step).toBe('gapdh')
    expect(store.savedStepNumber('glucose')).toBe(8)
    // «Fortsett fra steg 8» i «Følg».
    store.resume('glucose')
    expect(store.stepId).toBe('gapdh')
    // Forlates den på nytt midtveis, kommer merket tilbake.
    store.leave()
    expect(store.left).toBe(true)
  })

  test('forlatt på siste steg: ingen merke, men trinnet huskes', () => {
    const { store } = makeStore()
    store.start('glucose')
    store.go(store.route.length - 1)
    const last = store.stepId
    store.leave()
    expect(store.active).toBe(false)
    expect(store.left).toBe(false)
    expect(store.saved?.step).toBe(last)
    // Ett steg før slutten: merket står.
    store.resume('glucose')
    store.go(store.route.length - 2)
    store.leave()
    expect(store.left).toBe(true)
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

  test('GLUT-trinnet heter fortsatt glut: gamle lenker og lagret posisjon virker', () => {
    // En lenke fra før glukoseopptaket ble en reaksjon (steg=glut).
    const linked = makeStore(memoryStorage(), { id: 'glucose', step: 'glut', choices: {} })
    expect(linked.store.stepId).toBe('glut')
    expect(linked.store.index).toBe(1)
    expect(linked.position()).toEqual({ id: 'glucose', step: 'glut', choices: {} })
    // Lagret posisjon på GLUT-trinnet: «Fortsett fra steg 2».
    const saved = makeStore(
      memoryStorage({
        [JOURNEY_STORAGE_KEY]: JSON.stringify({ id: 'glucose', step: 'glut', choices: {} }),
      }),
    )
    expect(saved.store.savedStepNumber('glucose')).toBe(2)
    saved.store.resume('glucose')
    expect(saved.store.stepId).toBe('glut')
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

describe('steg 6: «Spør meg først», skyttelen steg for steg og avspilling', () => {
  test('«Spør meg først»: kortet spør, regnskapet holder, og «Vis svaret» viser trinnet', () => {
    const { store, position, storage } = makeStore()
    store.start('glucose')
    expect(store.recall).toBe(false)
    store.setRecall(true)
    expect(position()?.recall).toBe(true)
    // Stedet (start) spørres det ikke om.
    expect(store.asking).toBe(false)
    store.goTo('hexokinase')
    store.goTo('pfk1')
    expect(store.asking).toBe(true)
    // Regnskapet står som etter heksokinase til svaret er vist.
    expect(store.shownIndex).toBe(store.index - 1)
    expect(store.shownRun?.totals.atp).toBe(-1)
    expect(store.stepRun?.totals.atp).toBe(-2)
    store.reveal()
    expect(store.asking).toBe(false)
    expect(store.shownRun?.totals.atp).toBe(-2)
    // Svaret som er vist, står til økten er over: tilbake og fram spør ikke igjen.
    store.prev()
    store.next()
    expect(store.stepId).toBe('pfk1')
    expect(store.asking).toBe(false)
    // Huskes med trinnet.
    expect(JSON.parse(storage.data.get(JOURNEY_STORAGE_KEY)!).recall).toBe(true)
    // Av: ingen spørsmål.
    store.next()
    expect(store.asking).toBe(true)
    store.setRecall(false)
    expect(store.asking).toBe(false)
    expect(position()?.recall).toBeUndefined()
  })

  test('«Spør meg først» følger med til en ny reise og når reisen fortsettes', () => {
    const { store, storage } = makeStore()
    store.start('glucose')
    store.setRecall(true)
    store.goTo('aldolase')
    store.leave()
    const again = makeStore(storage)
    again.store.resume('glucose')
    expect(again.store.stepId).toBe('aldolase')
    expect(again.store.recall).toBe(true)
    expect(again.store.asking).toBe(true)
    again.store.start('glucose')
    expect(again.store.recall).toBe(true)
  })

  test('skyttelen steg for steg: inn og ut, i adressen, og samme sluttsum', () => {
    for (const [option, total] of [
      ['g3p', 30],
      ['ma', 32],
    ] as const) {
      const { store, position } = makeStore()
      store.start('glucose')
      store.goTo('oxygen')
      store.choose('oxygen', 'aerobic')
      store.goTo('shuttle')
      store.choose('shuttle', option)
      expect(store.stepId).toBe('shuttle-run')
      expect(store.switchHere).toBe('shuttle-steps')
      const length = store.route.length
      store.setExpand('shuttle-steps', true)
      expect(position()?.expand).toEqual(['shuttle-steps'])
      expect(store.entry?.sub?.first).toBe(true)
      expect(store.stepId).toMatch(/^shuttle-run\//)
      const inner = store.route.filter((entry) => entry.sub).length
      expect(store.route.length).toBe(length - 1 + inner)
      expect(store.result.totals.atp).toBe(total)
      // Neste går gjennom veiens trinn, og så videre i kjeden.
      for (let i = 0; i < inner; i++) store.next()
      expect(store.stepId).toBe('complex-i')
      // Tilbake inn i veien og av: man står på veien som ett trinn.
      store.prev()
      expect(store.entry?.sub).not.toBeNull()
      store.setExpand('shuttle-steps', false)
      expect(store.stepId).toBe('shuttle-run')
      expect(position()?.expand).toBeUndefined()
      expect(store.result.totals.atp).toBe(total)
    }
  })

  test('en lenke til veien mens den vises steg for steg (og omvendt) gir samme sted', () => {
    const at = (step: string, expand?: string[]) =>
      makeStore(memoryStorage(), {
        id: 'glucose',
        step,
        choices: { oxygen: 'aerobic', shuttle: 'ma' },
        ...(expand ? { expand } : {}),
      }).store
    const stepped = at('shuttle-run', ['shuttle-steps'])
    expect(stepped.entry?.sub?.first).toBe(true)
    const whole = at('shuttle-run/malate-dehydrogenase-cytosolic')
    expect(whole.stepId).toBe('shuttle-run')
    // Ukjente brytere fjernes.
    const odd = at('pfk1', ['tull'])
    expect(odd.expand).toEqual([])
    expect(odd.normalized?.expand).toBeUndefined()
  })

  test('avspilling: går, stopper ved veivalget og til slutt, og pauses av studenten', () => {
    const { store } = makeStore()
    store.start('glucose')
    expect(store.canPlay).toBe(true)
    store.play()
    expect(store.playing).toBe(true)
    let guard = 0
    while (store.playing && guard++ < 50) store.autoAdvance()
    expect(store.stepId).toBe('oxygen')
    expect(store.playing).toBe(false)
    expect(store.canPlay).toBe(false)
    store.play()
    expect(store.playing).toBe(false)
    // Studenten velger: avspillingen kan gå videre.
    store.choose('oxygen', 'anaerobic', false)
    expect(store.canPlay).toBe(true)
    store.play()
    while (store.playing && guard++ < 100) store.autoAdvance()
    expect(store.stepId).toBe('sum-anaerobic')
    expect(store.index).toBe(store.route.length - 1)
    expect(store.canPlay).toBe(false)
    // Studenten går selv: pause.
    store.go(2)
    store.play()
    store.next()
    expect(store.playing).toBe(false)
    store.play()
    store.goToSegment(1)
    expect(store.playing).toBe(false)
    store.play()
    store.togglePlay()
    expect(store.playing).toBe(false)
    store.play()
    store.leave()
    expect(store.playing).toBe(false)
  })

  test('avspilling: et trinn som ikke kom fra avspillingen (adressen), pauser', () => {
    let position = $state<JourneyQuery | null>(null)
    const store = new JourneyStore({
      read: () => position,
      write: (next) => (position = next),
      storage: memoryStorage(),
    })
    store.attach(graph, journeys)
    store.start('glucose')
    store.play()
    store.autoAdvance()
    store.observe()
    expect(store.stepId).toBe('glut')
    expect(store.playing).toBe(true)
    // Adressen endres utenfra (tilbake-knappen).
    position = { id: 'glucose', step: 'pfk1', choices: {} }
    store.observe()
    expect(store.playing).toBe(false)
  })

  test('avspilling: kartet lukkes (en annen visning), og reisen står stille når det åpnes igjen', () => {
    const { store, position } = makeStore()
    store.start('glucose')
    store.goTo('hexokinase')
    store.play()
    expect(store.playing).toBe(true)
    // MapView avmonteres (#/ark): reisen står i adressen, men avspillingen stopper.
    store.release()
    expect(store.playing).toBe(false)
    expect(position()?.step).toBe('hexokinase')
    // Tidtakeren som eventuelt fyrer etterpå, flytter ikke reisen.
    store.autoAdvance()
    store.observe()
    expect(store.stepId).toBe('hexokinase')
  })

  test('avspilling med «Spør meg først»: venter på svaret, uten å stoppe', () => {
    const { store } = makeStore()
    store.start('glucose')
    store.setRecall(true)
    store.goTo('hexokinase')
    expect(store.asking).toBe(true)
    store.play()
    store.autoAdvance()
    expect(store.stepId).toBe('hexokinase')
    expect(store.playing).toBe(true)
    store.reveal()
    store.autoAdvance()
    expect(store.stepId).toBe('phosphoglucose-isomerase')
    expect(store.asking).toBe(true)
    expect(store.playing).toBe(true)
  })

  test('farten og ventetiden', () => {
    const { store } = makeStore()
    store.start('glucose')
    store.goTo('pfk1')
    const slow = store.playDelay
    expect(slow).toBeGreaterThan(2400)
    store.cycleSpeed()
    expect(store.speed).toBe(1.5)
    expect(store.playDelay).toBe(Math.round((slow * 1) / 1.5))
    store.cycleSpeed()
    store.cycleSpeed()
    expect(store.speed).toBe(0.75)
  })
})

describe('flere reiser: hver reise huskes for seg', () => {
  test('gammel lagring (bare kart-reise) gir fortsatt «Fortsett fra steg n» for glukose', () => {
    const old = makeStore(
      memoryStorage({
        [JOURNEY_STORAGE_KEY]: JSON.stringify({ id: 'glucose', step: 'gapdh', choices: {} }),
      }),
    )
    expect(old.store.savedStepNumber('glucose')).toBe(8)
    expect(old.store.savedStepNumber('palmitate')).toBeNull()
    old.store.resume('glucose')
    expect(old.store.stepId).toBe('gapdh')
  })

  test('gammel lagring forsvinner ikke når en annen reise startes', () => {
    const storage = memoryStorage({
      [JOURNEY_STORAGE_KEY]: JSON.stringify({ id: 'glucose', step: 'gapdh', choices: {} }),
    })
    const { store } = makeStore(storage)
    // Kopien under reisens egen nøkkel, og kart-reise står som den var.
    expect(JSON.parse(storage.data.get(journeyStorageKey('glucose'))!).step).toBe('gapdh')
    expect(JSON.parse(storage.data.get(JOURNEY_STORAGE_KEY)!).id).toBe('glucose')
    store.start('palmitate')
    store.leave()
    expect(JSON.parse(storage.data.get(JOURNEY_STORAGE_KEY)!).id).toBe('palmitate')
    expect(store.savedStepNumber('glucose')).toBe(8)
    const next = makeStore(memoryStorage(Object.fromEntries(storage.data)))
    expect(next.store.savedStepNumber('glucose')).toBe(8)
    next.store.resume('glucose')
    expect(next.store.stepId).toBe('gapdh')
  })

  test('å starte palmitat endrer ikke glukosens lagrede steg', () => {
    const { store, storage } = makeStore()
    store.start('glucose')
    store.goTo('gapdh')
    store.leave()
    store.start('palmitate')
    store.goTo('cpt2')
    store.leave()
    // Sist brukte er palmitat (merket i statuslinjen), men glukosen står der den sto.
    expect(store.saved?.id).toBe('palmitate')
    expect(JSON.parse(storage.data.get(JOURNEY_STORAGE_KEY)!).id).toBe('palmitate')
    expect(JSON.parse(storage.data.get(journeyStorageKey('glucose'))!).step).toBe('gapdh')
    expect(store.savedStepNumber('glucose')).toBe(8)
    expect(store.savedStepNumber('palmitate')).toBe(9)
    // Også i en ny økt.
    const next = makeStore(memoryStorage(Object.fromEntries(storage.data)))
    expect(next.store.savedStepNumber('glucose')).toBe(8)
    expect(next.store.savedStepNumber('palmitate')).toBe(9)
    next.store.resume('glucose')
    expect(next.store.stepId).toBe('gapdh')
    next.store.resume('palmitate')
    expect(next.store.stepId).toBe('cpt2')
  })

  test('ugyldig JSON i én nøkkel påvirker ikke den andre', () => {
    const { store } = makeStore(
      memoryStorage({
        [JOURNEY_STORAGE_KEY]: '{ikke json',
        [journeyStorageKey('palmitate')]: JSON.stringify({
          id: 'palmitate',
          step: 'cpt1',
          choices: {},
        }),
        [journeyStorageKey('glucose')]: '[ødelagt',
      }),
    )
    expect(store.saved).toBeNull()
    expect(store.savedStepNumber('palmitate')).toBe(7)
    expect(store.savedStepNumber('glucose')).toBeNull()
  })

  test('brytere valideres per reise, og saved følger sist brukte', () => {
    const { store, storage } = makeStore(
      memoryStorage({
        [journeyStorageKey('palmitate')]: JSON.stringify({
          id: 'palmitate',
          step: 'cpt1',
          choices: {},
          expand: ['shuttle-steps'],
        }),
      }),
    )
    store.resume('palmitate')
    expect(store.stepId).toBe('cpt1')
    expect(store.expand).toEqual([])
    expect(store.saved).toEqual({ id: 'palmitate', step: 'cpt1', choices: {} })
    expect(JSON.parse(storage.data.get(JOURNEY_STORAGE_KEY)!).id).toBe('palmitate')
  })

  test('en tredje reise (alanin) huskes for seg, uten å røre de to andre', () => {
    const { store, storage } = makeStore()
    store.start('glucose')
    store.goTo('gapdh')
    store.leave()
    store.start('palmitate')
    store.goTo('cpt2')
    store.leave()
    store.start('alanine')
    store.goTo('arginase')
    store.leave()
    expect(store.saved?.id).toBe('alanine')
    expect(JSON.parse(storage.data.get(journeyStorageKey('alanine'))!).step).toBe('arginase')
    expect(store.savedStepNumber('glucose')).toBe(8)
    expect(store.savedStepNumber('palmitate')).toBe(9)
    expect(store.savedStepNumber('alanine')).toBe(15)
    const next = makeStore(memoryStorage(Object.fromEntries(storage.data)))
    expect(next.store.savedStepNumber('alanine')).toBe(15)
    next.store.resume('alanine')
    expect(next.store.stepId).toBe('arginase')
    next.store.resume('glucose')
    expect(next.store.stepId).toBe('gapdh')
  })

  test('aminosyrereisen hele veien med Neste: 1 per urea til slutt, med begge valg', () => {
    for (const option of [null, 'burn']) {
      const { store } = makeStore()
      store.start('alanine')
      expect(store.stepId).toBe('start')
      let guard = 0
      while (store.index < store.route.length - 1 && guard++ < 100) {
        if (option && store.stepId === 'fate') store.choose('fate', option, false)
        store.next()
      }
      expect(store.stepId).toBe('sum-urea')
      expect(store.route).toHaveLength(23)
      expect(store.route.some((entry) => entry.id === 'pyruvate-dehydrogenase')).toBe(!!option)
      expect(store.result.totals).toEqual({ atp: 1, nadh: 0, co2: -1 })
      expect(store.checks.every((check) => check.ok)).toBe(true)
    }
  })

  test('palmitatreisen hele veien med Neste: 106 til slutt', () => {
    const { store } = makeStore()
    store.start('palmitate')
    expect(store.stepId).toBe('start')
    let guard = 0
    while (store.index < store.route.length - 1 && guard++ < 100) store.next()
    expect(store.stepId).toBe('sum-palmitate')
    expect(store.result.totals).toEqual({ atp: 106, nadh: 0, fadh2: 0, co2: 16 })
    expect(store.checks.every((check) => check.ok)).toBe(true)
  })
})
