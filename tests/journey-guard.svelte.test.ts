// «Skjul navn» i reiseloggen (steg 5, rest): regnskapet og skyttelkortet røper ikke
// enzymnavnene. Samme vakt som reaksjonskortet (src/map/journey/guard.ts).
import { afterEach, describe, expect, test } from 'vitest'
import { guardedEnzymeName } from '../src/map/journey/guard'
import { loadGraph } from '../src/model/load'
import { app } from '../src/store/app.svelte'

const { graph } = loadGraph()

afterEach(() => {
  app.setHidden('enzymes', false)
  app.setHidden('metabolites', false)
})

describe('kortnavnene ved trinnene', () => {
  test('forkortelsen, eller et nøytralt «Trinn n» når enzymnavnet er skjult', () => {
    const shown = guardedEnzymeName(graph, 'complex-i')
    expect(shown.length).toBeGreaterThan(0)
    app.setHidden('enzymes', true)
    const hidden = guardedEnzymeName(graph, 'complex-i')
    expect(hidden).not.toBe(shown)
    expect(hidden).toMatch(/^Trinn \d+$|skjult/)
    // Avslørt: navnet igjen.
    const enzyme = graph.reactions.get('complex-i')!.enzyme!
    app.reveal('enzymes', enzyme)
    expect(guardedEnzymeName(graph, 'complex-i')).toBe(shown)
  })

  test('fullt navn i skyttelkortet, og ukjent reaksjon gir id-en', () => {
    const full = guardedEnzymeName(graph, 'gapdh', false)
    const enzyme = graph.enzymes.get(graph.reactions.get('gapdh')!.enzyme!)!
    expect(full).toBe(enzyme.name.nb)
    expect(guardedEnzymeName(graph, 'finnes-ikke')).toBe('finnes-ikke')
    app.setHidden('enzymes', true)
    expect(guardedEnzymeName(graph, 'gapdh', false, 'Trinn 1')).toBe('Trinn 1')
  })
})
