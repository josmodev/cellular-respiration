// Skinnen, panelene og statuslinjen over kartet (src/map/rail, INTEGRATION.md del 6).
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { RAIL_TOOLS, RAIL_UI } from '../src/map/rail/text'
import { app } from '../src/store/app.svelte'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

/** Alle tekstene i RAIL_UI, også de som lages av funksjoner. */
function texts(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (typeof value === 'function') return [String((value as (n: number) => string)(14))]
  if (value && typeof value === 'object') return Object.values(value).flatMap(texts)
  return []
}

describe('skinnen', () => {
  test('verktøyene står i godkjent rekkefølge, og hvert har knapp og overskrift', () => {
    expect(RAIL_TOOLS).toEqual(['follow', 'week', 'hide', 'layers', 'legend'])
    expect(RAIL_TOOLS.map((tool) => RAIL_UI.tools[tool].label)).toEqual([
      'Følg',
      'Moduluke',
      'Skjul navn',
      'Lag',
      'Tegn',
    ])
    for (const tool of RAIL_TOOLS) expect(RAIL_UI.headings[tool].length).toBeGreaterThan(0)
  })

  test('verktøyet heter «Skjul navn» overalt, aldri «Blindkart», og «uke» står aldri alene', () => {
    const all = [
      ...texts(RAIL_UI),
      read('src/views/MapView.svelte'),
      read('src/map/rail/HidePanel.svelte'),
      read('src/map/rail/StatusLine.svelte'),
    ].join('\n')
    expect(all).not.toMatch(/blindkart/i)
    expect(texts(RAIL_UI).join('\n')).not.toMatch(/(^|[^a-zæøå])uke\b/i)
  })

  test('de flytende knappene er erstattet av skinnen, panelet og statuslinjen', () => {
    const map = read('src/views/MapView.svelte')
    expect(map).toContain('<MapRail')
    expect(map).toContain('<RailFlyout')
    expect(map).toContain('<StatusLine')
    expect(map).not.toContain('WeekControl')
    expect(map).not.toContain('<WeekSummary')
    // Tegnforklaringen har innholdet sitt, uten egen knapp og ramme
    expect(map).toContain('<Legend open embedded')
    // de tre krokene til kartquizen står der fortsatt
    expect(map.match(/KARTQUIZ-KROK [123] av 3/g)).toHaveLength(3)
  })

  test('kontrollene står før kartet, så Tab kommer til skinnen før stasjonene', () => {
    const map = read('src/views/MapView.svelte')
    const markup = map.slice(map.indexOf('<section class="root"'))
    expect(markup.indexOf('<MapRail')).toBeLessThan(markup.indexOf('<MapCanvas'))
    expect(markup.indexOf('<StatusLine')).toBeLessThan(markup.indexOf('<MapCanvas'))
  })

  test('panelet åpnes med aria-expanded, og Esc lukker det før detaljpanelet', () => {
    const rail = read('src/map/rail/MapRail.svelte')
    expect(rail).toContain('aria-expanded={open === tool}')
    expect(rail).toContain('aria-controls="mk-rail-{tool}"')
    const map = read('src/views/MapView.svelte')
    expect(map).toMatch(/case 'Escape':\s*if \(tool\) \{\s*closeTool\(\)/)
  })

  test('merket sier hvor mange navn som er vist igjen, og bare for gruppene som er skjult', () => {
    expect(RAIL_UI.namesHidden('stoffer, enzymer')).toBe('Navn skjult: stoffer, enzymer')
    expect(RAIL_UI.namesHidden('stoffer, enzymer', 1)).toBe(
      'Navn skjult: stoffer, enzymer (1 vist)',
    )
    expect(RAIL_UI.structuresHidden(0)).toBe('Strukturformler skjult')
    expect(RAIL_UI.structuresHidden(2)).toBe('Strukturformler skjult (2 vist)')

    app.resetRevealed()
    app.reveal('metabolites', 'glucose')
    app.reveal('enzymes', 'hexokinase')
    app.reveal('structures', 'glucose')
    expect(app.revealedIn(['metabolites', 'enzymes'])).toBe(2)
    expect(app.revealedIn(['metabolites'])).toBe(1)
    expect(app.revealedIn(['structures'])).toBe(1)
    app.resetRevealed()
    expect(app.revealedIn(['metabolites', 'enzymes', 'structures'])).toBe(0)
  })

  test('«Skjul navn» er slått av i skinnen mens kartquizen går', () => {
    const map = read('src/views/MapView.svelte')
    expect(map).toContain('disabled={mapQuiz.active ? { hide: RAIL_UI.hideInQuiz } : {}}')
    const rail = read('src/map/rail/MapRail.svelte')
    expect(rail).toContain("aria-disabled={off ? 'true' : undefined}")
  })
})
