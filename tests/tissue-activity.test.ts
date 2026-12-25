// «Fremhev vev»: vevstabellen, hvilke veier som fremheves, adressen og panelet.
import { render } from 'svelte/server'
import { describe, expect, test } from 'vitest'
import { computeLayout } from '../src/derive/layout'
import { choiceMiss, pathwayEmphasis, pathwayMarks } from '../src/map/family'
import HistologyDetail from '../src/map/panel/HistologyDetail.svelte'
import { loadGraph } from '../src/model/load'
import { app } from '../src/store/app.svelte'
import { parseTissueQuery, TISSUE_CHOICES, tissueQueryFor } from '../src/store/route'
import { loadActivity, parseActivity, rowsOf, tissuePathways } from '../src/tissue/activity'

const { graph } = loadGraph()
const map = computeLayout(graph)
const { activity, problems } = loadActivity()
const on = (tissue: string) => tissuePathways(graph, activity, tissue)!

describe('vevstabellen', () => {
  test('er lest uten feil, alt er utkast med kilde, og vevene er de som kan velges', () => {
    expect(problems).toEqual([])
    expect(activity.tissues.map((t) => t.id)).toEqual([...TISSUE_CHOICES])
    for (const row of activity.rows) {
      expect(row.review.status, row.id).toBe('draft')
      expect(row.review.sources.length, row.id).toBeGreaterThan(0)
    }
  })

  test('melder ukjente veier og vev, og en vei i to rader', () => {
    const text = `tissues: [{ id: liver, name: Lever, entry: tissue-liver }]
rows:
  - { id: activity-a, name: a, pathways: [glycolysis, tull], levels: { liver: ja }, review: { status: draft } }
  - { id: activity-b, name: b, pathways: [glycolysis], levels: { hud: ja }, review: { status: draft } }
`
    expect(parseActivity(text, graph).problems.map((p) => p.code)).toEqual([
      'unknown-reference',
      'duplicate-id',
      'unknown-reference',
    ])
    expect(parseActivity('rows: [', graph).problems[0].code).toBe('yaml-syntax')
  })
})

describe('fremhevingen', () => {
  test('erytrocytten har glykolyse og pentosefosfatvei, men ingenting i mitokondriet', () => {
    const red = on('erythrocyte')
    for (const id of ['glycolysis', 'anaerobic-glycolysis', 'pentose-phosphate-pathway'])
      expect(red.has(id), id).toBe(true)
    for (const id of ['tca-cycle', 'oxphos', 'beta-oxidation', 'transcription'])
      expect(red.has(id), id).toBe(false)
  })

  test('levercellen, som kartet tegner, har alt unntatt det som hører til andre vev', () => {
    const liver = on('liver')
    expect(liver.has('urea-cycle')).toBe(true)
    // Ikke i tabellen, men tegnet i levercellen.
    expect(liver.has('purine-synthesis')).toBe(true)
    expect(liver.has('lipolysis')).toBe(false)
    expect(liver.has('ketone-body-utilization')).toBe(false)
  })

  test('hvert vev fremhever noe som er tegnet, og toner ned resten', () => {
    for (const tissue of TISSUE_CHOICES) {
      const routes = on(tissue)
      const marks = pathwayMarks(graph, map, routes)
      expect(marks.reactions.size, tissue).toBeGreaterThan(0)
      const emphasis = pathwayEmphasis(graph, (id) => routes.has(id), null)
      expect(
        [...emphasis.values()].some((e) => !e.on),
        tissue,
      ).toBe(true)
    }
    const red = on('erythrocyte')
    expect(choiceMiss((id) => red.has(id), ['tca-cycle'], null)).toEqual({
      week: false,
      family: true,
    })
    expect(choiceMiss((id) => red.has(id), ['glycolysis'], null)).toBeNull()
    expect(tissuePathways(graph, activity, null)).toBeNull()
  })

  test('temaet og vevet utelukker hverandre', () => {
    app.setFamily('lipid')
    app.setTissue('adipose')
    expect([app.family, app.tissue]).toEqual([null, 'adipose'])
    app.setFamily('carb')
    expect([app.family, app.tissue]).toEqual(['carb', null])
    app.setFamily(null)
  })

  test('knappen åpner innføringen når vevet slås på, ikke når det slås av', () => {
    app.select(null)
    app.toggleTissue('kidney', 'tissue-kidney')
    expect(app.tissue).toBe('kidney')
    expect(app.selected).toEqual({ kind: 'histology', id: 'tissue-kidney' })
    app.select(null)
    app.toggleTissue('kidney', 'tissue-kidney')
    expect([app.tissue, app.selected]).toEqual([null, null])
  })

  test('vevet står i adressen til kartet, og bare der', () => {
    const kart = { view: 'map', reaction: null } as const
    expect(tissueQueryFor('#/kart?moduluke=14', kart, 'kidney')).toBe(
      '#/kart?moduluke=14&vev=kidney',
    )
    expect(tissueQueryFor('#/kart?vev=kidney', kart, null)).toBe('#/kart')
    expect(tissueQueryFor('#/ov?vev=kidney', { view: 'quiz' }, 'kidney')).toBe('#/ov')
    expect(parseTissueQuery('#/kart?vev=kidney')).toBe('kidney')
    expect(parseTissueQuery('#/kart?vev=hud')).toBeNull()
    expect(parseTissueQuery('#/kart?tema=lipid&vev=kidney')).toBeNull()
  })
})

test('panelet for vevet viser radene med nivå, og de som ikke går der', () => {
  const entry = graph.histology.get('tissue-erythrocyte')!
  const { body } = render(HistologyDetail, { props: { graph, entry } })
  const rows = rowsOf(activity, 'erythrocyte')
  for (const row of [...rows.on, ...rows.off]) expect(body, row.id).toContain(row.name)
  expect(body).toContain('+++')
  expect(body).toContain('Går ikke her')
})
