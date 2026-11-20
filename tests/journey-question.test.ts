// «Spør meg først»: hvilke spørsmål kortet stiller følger av feltene i reaksjonen
// (src/map/journey/questions.ts), og kortet røper ikke veien eller bæreren før svaret er vist.
// Kortet rendres på tjenersiden (svelte/server), uten nettleser.
import { render } from 'svelte/server'
import { afterEach, describe, expect, test } from 'vitest'
import JourneyLog from '../src/map/journey/JourneyLog.svelte'
import { recallQuestionsFor } from '../src/map/journey/questions'
import { JOURNEY_UI } from '../src/map/journey/text'
import { loadGraph } from '../src/model/load'
import { app } from '../src/store/app.svelte'
import { journey } from '../src/store/journey.svelte'

const { graph } = loadGraph()
journey.attach(graph)
const Q = JOURNEY_UI.recallQuestions
const questions = (id: string) => recallQuestionsFor(graph.reactions.get(id)!)

afterEach(() => app.setTrip(null))

describe('spørsmålene følger innholdet', () => {
  test('et enzymtrinn med reversibilitet fra forelesningen: alle fire', () => {
    expect(questions('pfk1')).toEqual([Q.what, Q.enzyme, Q.change, Q.reversible])
  })

  test('en transport: transportøren og hva som fraktes, ikke reversibilitet', () => {
    for (const id of [
      'pyruvate-carrier',
      'adp-atp-translocase',
      'glutamate-aspartate-antiporter',
    ]) {
      expect(graph.reactions.get(id)!.flags).toContain('transport')
      expect(questions(id)).toEqual([Q.what, Q.transporter, Q.moved])
    }
  })

  test('drevet av en gradient (ATP-syntase): ikke reversibilitet', () => {
    expect(graph.reactions.get('atp-synthase')!.drivenBy.length).toBeGreaterThan(0)
    expect(questions('atp-synthase')).not.toContain(Q.reversible)
  })

  test('reversibiliteten står ikke i forelesningen: spørres ikke om', () => {
    for (const id of ['complex-i', 'glycerol-3-phosphate-dehydrogenase-mitochondrial']) {
      expect(graph.reactions.get(id)!.reversibleInLecture).toBe(false)
      expect(questions(id)).toEqual([Q.what, Q.enzyme, Q.change])
    }
  })
})

describe('spørsmålskortet', () => {
  const ask = (step: string) => {
    app.setTrip({
      id: 'glucose',
      step,
      choices: { oxygen: 'aerobic', shuttle: 'g3p' },
      recall: true,
    })
    expect(journey.asking).toBe(true)
    return render(JourneyLog, { props: { graph, narrow: false } }).body
  }

  test('kickeren er bare «Trinn n av m», uten veien eller bæreren', () => {
    const pdh = ask('pyruvate-dehydrogenase')
    expect(pdh).toContain('Trinn')
    expect(pdh).not.toContain(graph.pathways.get('pyruvate-oxidation')!.name.nb)
    const c2 = ask('complex-ii')
    expect(c2).not.toContain(JOURNEY_UI.forCarrier('FADH₂'))
    expect(c2).not.toContain(graph.pathways.get('oxphos-succinate')!.name.nb)
  })

  test('transportøren: ikke spørsmålet om reversibilitet', () => {
    const carrier = ask('pyruvate-carrier')
    expect(carrier).toContain(Q.transporter)
    expect(carrier).not.toContain(Q.reversible)
    expect(ask('pfk1')).toContain(Q.reversible)
  })
})
