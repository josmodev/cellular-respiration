// Skinnen, panelene og statuslinjen over kartet (src/map/rail, INTEGRATION.md del 6).
import { readFileSync } from 'node:fs'
import { render } from 'svelte/server'
import { describe, expect, test } from 'vitest'
import { blockedTools } from '../src/map/rail/blocked'
import { visibleRects } from '../src/map/rail/rects'
import MapRail from '../src/map/rail/MapRail.svelte'
import { RAIL_TOOLS, RAIL_UI, type RailTool } from '../src/map/rail/text'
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
    // «Øv» står rett etter «Følg» (SPEC.md §3.1, etappe Ø3).
    expect(RAIL_TOOLS).toEqual(['follow', 'practice', 'week', 'focus', 'hide', 'layers', 'legend'])
    expect(RAIL_TOOLS.map((tool) => RAIL_UI.tools[tool].label)).toEqual([
      'Følg',
      'Øv',
      'Moduluke',
      'Fokus',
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
    expect(map).toMatch(/<Legend\s+open\s+embedded/)
    // de tre krokene til øvingen (som erstattet kartquizen i Ø3) står der
    expect(map.match(/ØVING-KROK [123] av 3/g)).toHaveLength(3)
    expect(map).not.toContain('mapQuiz')
  })

  test('kontrollene står før kartet, så Tab kommer til skinnen før stasjonene', () => {
    const map = read('src/views/MapView.svelte')
    const markup = map.slice(map.indexOf('<section class="root"'))
    expect(markup.indexOf('<MapRail')).toBeLessThan(markup.indexOf('<MapCanvas'))
    expect(markup.indexOf('<StatusLine')).toBeLessThan(markup.indexOf('<MapCanvas'))
  })

  test('panelet åpnes med aria-expanded, og Esc lukker det før detaljpanelet', () => {
    const noop = () => {}
    const props = { ontool: noop, onzoom: noop, onfit: noop, oncell: noop }
    const expanded = (open: RailTool | null) =>
      [
        ...render(MapRail, { props: { ...props, open } }).body.matchAll(
          /<button[^>]*aria-expanded="true"[^>]*aria-controls="mk-rail-([a-z]+)"/g,
        ),
      ].map((m) => m[1])
    for (const tool of RAIL_TOOLS) expect(expanded(tool)).toEqual([tool])
    expect(expanded(null)).toEqual([])
    // På telefon (≤ 560 px) står «Tegn» ikke i linjen, og «Lag» står som åpen for
    // tegnforklaringen (MediaQuery; på tjenersiden er den av).
    const rail = read('src/map/rail/MapRail.svelte')
    expect(rail).toContain("tool === 'layers' && open === 'legend' && legendInLayers.current")
    expect(rail).toContain('aria-expanded={open === owner(tool)}')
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

  test('«Skjul navn», «Følg» og «Fokus» er slått av i skinnen mens en økt går', () => {
    expect(blockedTools({ quiz: true, journey: false })).toEqual({
      hide: RAIL_UI.hideInQuiz,
      follow: RAIL_UI.followInQuiz,
      focus: RAIL_UI.focusInQuiz,
    })
    // Quizen går foran: en reise i adressen mens quizen går, endrer ikke svaret.
    expect(blockedTools({ quiz: true, journey: true })).toEqual(
      blockedTools({ quiz: true, journey: false }),
    )
    const map = read('src/views/MapView.svelte')
    expect(map).toContain('blockedTools({ quiz: practice.active, journey: journey.active })')
    expect(map).toContain('disabled={blocked}')
    const rail = read('src/map/rail/MapRail.svelte')
    expect(rail).toContain("aria-disabled={off ? 'true' : undefined}")
  })
})

describe('kartet flyr og tilpasser seg med skinnen', () => {
  test('et element som er tatt ut av siden (null) hoppes over, ikke bare undefined', () => {
    const rect = (width: number, height: number) =>
      ({ getBoundingClientRect: () => ({ width, height }) as DOMRect }) as Element
    // Knappen over detaljarket på mobil blir null når arket lukkes (bind:this)
    expect(visibleRects([rect(100, 30), null, undefined, rect(0, 0)])).toHaveLength(1)
    expect(() => visibleRects([null, null])).not.toThrow()
    const map = read('src/views/MapView.svelte')
    expect(map).toContain('visibleRects([statusEl, loneEl])')
  })

  test('i «Moduluke» flyr en tegnet vei kartet dit, en vei som ikke er tegnet, velges bare', () => {
    const week = read('src/map/rail/WeekPanel.svelte')
    expect(week).toMatch(
      /planned\s*\?\s*app\.select\(\{ kind: 'pathway', id: hit\.pathway\.id \}\)\s*:\s*app\.flyTo\(\{ kind: 'pathway', id: hit\.pathway\.id \}\)/,
    )
    // et trinn i oppsummeringen flyr også dit
    expect(week).toContain("app.flyTo({ kind: 'reaction', id: step.reaction.id })")
  })
})

test('«Tilpass» står også i linjen på telefon, bare + og − viker', () => {
  const rail = read('src/map/rail/MapRail.svelte')
  expect(rail).toContain(
    '<button type="button" class="tool" title={RAIL_UI.fitTitle} onclick={onfit}>',
  )
  expect(rail.match(/class="tool small extra"/g)).toHaveLength(2)
})
