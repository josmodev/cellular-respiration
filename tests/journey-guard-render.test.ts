// «Skjul navn» i reiseloggen, rendret: regnskapet og skyttelkortet røper ikke enzymnavnene
// eller veiens sammendrag når navnene er skjult. Rendres på tjenersiden (svelte/server),
// uten nettleser, med det ekte innholdet.
import { render } from 'svelte/server'
import { afterEach, describe, expect, test } from 'vitest'
import JourneyLedger from '../src/map/journey/JourneyLedger.svelte'
import JourneyLog from '../src/map/journey/JourneyLog.svelte'
import { loadGraph } from '../src/model/load'
import { app } from '../src/store/app.svelte'
import { journey } from '../src/store/journey.svelte'

const { graph } = loadGraph()
journey.attach(graph)

afterEach(() => {
  for (const group of ['enzymes', 'metabolites', 'routes'] as const) app.setHidden(group, false)
  app.setTrip(null)
})

const at = (step: string, shuttle: 'g3p' | 'ma') =>
  app.setTrip({ id: 'glucose', step, choices: { oxygen: 'aerobic', shuttle } })

const enzymeNames = (ids: string[]) =>
  ids.flatMap((id) => {
    const enzyme = graph.enzymes.get(graph.reactions.get(id)?.enzyme ?? '')
    return enzyme ? [enzyme.name.nb, ...(enzyme.name.abbr ? [enzyme.name.abbr] : [])] : []
  })

describe('regnskapet med «Skjul navn»', () => {
  test('H⁺ per bærer ved kompleks I nevner ikke kompleksene når enzymene er skjult', () => {
    at('complex-i', 'g3p')
    const names = enzymeNames(['complex-i', 'complex-iii', 'complex-iv'])
    const shown = render(JourneyLedger, { props: { graph } }).body
    expect(names.some((name) => shown.includes(name))).toBe(true)
    app.setHidden('enzymes', true)
    const hidden = render(JourneyLedger, { props: { graph } }).body
    for (const name of names) expect(hidden).not.toContain(name)
    expect(hidden).toMatch(/Trinn \d/)
  })
})

describe('skyttelkortet med «Skjul navn»', () => {
  test('trinnene og sammendraget holdes tilbake', () => {
    at('shuttle-run', 'ma')
    const pathway = graph.pathways.get('malate-aspartate-shuttle')!
    const reactions = pathway.steps.map((s) => s.reaction)
    const summaryStart = pathway.summary!.slice(0, 40)
    const props = { graph, narrow: false }
    const shown = render(JourneyLog, { props }).body
    expect(shown).toContain(summaryStart)
    for (const group of ['enzymes', 'metabolites', 'routes'] as const) app.setHidden(group, true)
    const hidden = render(JourneyLog, { props }).body
    expect(hidden).not.toContain(summaryStart)
    expect(hidden).not.toContain(pathway.name.nb)
    for (const name of enzymeNames(reactions)) expect(hidden).not.toContain(`>${name}<`)
  })
})
