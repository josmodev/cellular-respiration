// «matriks» i regnskapet: kildekoden bruker kortnavnet fra innholdet, ikke et ord skrevet i
// koden (steg 5, rester). Kjøres uten nettleser. At «Skjul navn» virker i regnskapet og
// skyttelkortet, prøves ved å rendre komponentene (journey-guard-render.test.ts).
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { loadGraph } from '../src/model/load'

const { graph } = loadGraph()
const source = (file: string) =>
  readFileSync(new URL(`../src/map/journey/${file}`, import.meta.url), 'utf8')

describe('regnskapets småskrift', () => {
  test('«matriks» fra innholdet (kortnavnet på kompartmentet), ikke skrevet i koden', () => {
    expect(graph.compartments.get('matrix')?.short).toBe('matriks')
    expect(source('JourneyLedger.svelte')).toContain('compartment?.short')
    expect(source('JourneyLedger.svelte')).not.toContain("'matriks'")
  })
})
