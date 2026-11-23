// Panelet «Søk» (SearchPanel.svelte) som atferd: tilstanden og tastene i
// src/map/rail/searchCombo.svelte.ts, kjørt med Sveltes kjøretid for nettleseren. Testmiljøet
// har ingen DOM (tests/env/client.ts), så komponenten monteres ikke; den gjør ikke annet enn å
// sende tastene hit og vise `hits`, `active` og `status`.
import { describe, expect, test } from 'vitest'
import { indexName, type SearchEntry, type SearchKind } from '../src/derive/search'
import { SearchCombo } from '../src/map/rail/searchCombo.svelte'
import { RAIL_UI } from '../src/map/rail/text'

function entry(kind: SearchKind, id: string, nb: string): SearchEntry {
  const name = { nb, en: nb, aliases: [] }
  return { kind, id, name, fields: indexName(name) }
}

const index: SearchEntry[] = [
  entry('metabolite', 'glucose', 'glukose'),
  entry('enzyme', 'gk', 'glukokinase'),
  entry('pathway', 'glycolysis', 'glykolysen'),
]

const ids = (combo: SearchCombo) => combo.hits.map((hit) => hit.entry.id)

describe('panelet «Søk»', () => {
  test('første rad er markert når listen endres, og pil ned går til rad 1', () => {
    const combo = new SearchCombo(() => index)
    expect(combo.active).toBe(-1)
    combo.setQuery('glu')
    expect(ids(combo)).toEqual(['gk', 'glucose'])
    expect(combo.active).toBe(0)
    expect(combo.key({ key: 'ArrowDown' })).toEqual({ kind: 'move', to: 1 })
    expect(combo.active).toBe(1)
    // Ny spørring: tilbake til første rad.
    combo.setQuery('gl')
    expect(combo.active).toBe(0)
    expect(ids(combo)).toEqual(['glycolysis', 'gk', 'glucose'])
  })

  test('pilene går rundt', () => {
    const combo = new SearchCombo(() => index)
    combo.setQuery('gl')
    combo.key({ key: 'ArrowUp' })
    expect(combo.active).toBe(2)
    combo.key({ key: 'ArrowDown' })
    expect(combo.active).toBe(0)
  })

  test('Enter velger den markerte raden, uten piltaster den første', () => {
    const combo = new SearchCombo(() => index)
    combo.setQuery('gl')
    const first = combo.key({ key: 'Enter' })
    expect(first?.kind === 'pick' && first.hit.entry.id).toBe('glycolysis')
    combo.key({ key: 'ArrowDown' })
    const second = combo.key({ key: 'Enter' })
    expect(second?.kind === 'pick' && second.hit.entry.id).toBe('gk')
  })

  test('Esc lukker', () => {
    const combo = new SearchCombo(() => index)
    expect(combo.key({ key: 'Escape' })).toEqual({ kind: 'close' })
  })

  test('under en IME-sammensetning gjør ingen tast noe', () => {
    const combo = new SearchCombo(() => index)
    combo.setQuery('gl')
    expect(combo.key({ key: 'Enter', isComposing: true })).toBeNull()
    expect(combo.key({ key: 'Enter', keyCode: 229 })).toBeNull()
    expect(combo.key({ key: 'ArrowDown', isComposing: true })).toBeNull()
    expect(combo.key({ key: 'Escape', isComposing: true })).toBeNull()
    expect(combo.active).toBe(0)
  })

  test('uten treff: Enter og pilene er ikke panelets, og statuslinjen sier det', () => {
    const combo = new SearchCombo(() => index)
    combo.setQuery('xyz')
    expect(combo.active).toBe(-1)
    expect(combo.key({ key: 'Enter' })).toBeNull()
    expect(combo.key({ key: 'ArrowDown' })).toBeNull()
    expect(combo.status).toBe(RAIL_UI.searchNone)
  })

  test('statuslinjen: «N treff», og tom for mellomrom, «-» og «+»', () => {
    const combo = new SearchCombo(() => index)
    combo.setQuery('gl')
    expect(combo.status).toBe('3 treff')
    for (const q of ['  ', '-', '+']) {
      combo.setQuery(q)
      expect(combo.status).toBe('')
      expect(combo.hits).toEqual([])
    }
  })

  test('pekeren markerer raden den står over', () => {
    const combo = new SearchCombo(() => index)
    combo.setQuery('gl')
    combo.point(2)
    expect(combo.active).toBe(2)
    combo.point(9)
    expect(combo.active).toBe(2)
  })
})
