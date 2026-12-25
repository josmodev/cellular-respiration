// «I mikroskopet»: innholdet, tallene i figurene, navnene som åpner det, og de lokale bildene.
import { readdirSync, readFileSync } from 'node:fs'
import { render } from 'svelte/server'
import { describe, expect, test } from 'vitest'
import { buildSearchIndex, searchWithTotal } from '../src/derive/search'
import { computeLayout } from '../src/derive/layout'
import { targetOf } from '../src/map/view'
import HistologyDetail from '../src/map/panel/HistologyDetail.svelte'
import { HISTOLOGY_MARKS } from '../src/map/panel/HistologyFigure.svelte'
import { SECTION_MARKS } from '../src/map/panel/SectionFigure.svelte'
import { imagesOf } from '../src/map/panel/histologyImages'
import { histologyOf } from '../src/model/graph'
import { loadGraph } from '../src/model/load'

const { graph, problems } = loadGraph()
const entries = [...graph.histology.values()]

describe('I mikroskopet', () => {
  test('innholdet er lest uten feil, og alt er utkast med kursheftet som kilde', () => {
    expect(problems.filter((p) => p.severity === 'error')).toEqual([])
    expect(entries.length).toBeGreaterThan(0)
    for (const entry of entries) {
      expect(entry.review.status, entry.id).toBe('draft')
      expect(
        entry.review.sources.map((ref) => ref.source),
        entry.id,
      ).toContain('histology-course-guide')
    }
  })

  test('hver figur har ett tall per punkt i listen, inne i tegningen', () => {
    for (const entry of entries) {
      const marks = { ...HISTOLOGY_MARKS, ...SECTION_MARKS }[entry.figure]
      expect(marks.length, entry.id).toBe(entry.lookFor.length)
      for (const [x, y] of marks) {
        expect(x > 10 && x < 310 && y > 10 && y < 210, entry.id).toBe(true)
      }
    }
  })

  test('hver innføring kan nås fra kartet: et navn i tegningen, et stoff eller et vev', () => {
    const opened = new Set(graph.layout.cell?.labels.map((label) => label.opens))
    const map = computeLayout(graph)
    for (const entry of entries) {
      expect(opened.has(entry.id) || entry.metabolites.length > 0 || !!entry.tissue, entry.id).toBe(
        true,
      )
      expect(targetOf(graph, map, { kind: 'histology', id: entry.id }), entry.id).not.toBeNull()
    }
  })

  test('panelet for rommet og stoffet viser innføringen, og søket finner den', () => {
    expect(histologyOf(graph, 'compartments', 'matrix').map((h) => h.id)).toEqual([
      'em-mitochondrion',
    ])
    expect(histologyOf(graph, 'metabolites', 'glycogen').map((h) => h.id)).toEqual(['em-glycogen'])
    const index = buildSearchIndex(graph, computeLayout(graph))
    expect(searchWithTotal(index, 'plasmacelle').hits[0]?.entry.id).toBe('em-rough-er')
  })

  test('panelet holder svaret tilbake til man ber om det', () => {
    for (const entry of entries) {
      const { body } = render(HistologyDetail, { props: { graph, entry } })
      expect(body).toContain(entry.lookFor[0].name)
      if (entry.question) expect(body).not.toContain(entry.question.answer)
    }
  })

  test('egne bilder hører til innføringen med samme navn, i nummerrekkefølge', () => {
    const at = (name: string) => `/SkoleForelesninger/Histologi/${name}`
    const files = {
      [at('em-nucleus-10.png')]: 'c',
      [at('em-nucleus-2.jpg')]: 'b',
      [at('em-nucleus.JPG')]: 'a',
      [at('em-nucleus-x.jpg')]: 'feil',
      [at('em-golgi.jpg')]: 'golgi',
    }
    expect(imagesOf('em-nucleus', files)).toEqual(['a', 'b', 'c'])
    expect(imagesOf('em-lysosome', files)).toEqual([])
  })

  test('ingen gjestelenke med token ligger i innholdet eller koden', () => {
    const root = new URL('../', import.meta.url)
    for (const dir of ['content', 'src']) {
      for (const f of readdirSync(new URL(`${dir}/`, root), {
        recursive: true,
        encoding: 'utf8',
      })) {
        if (!/\.(ya?ml|ts|svelte)$/.test(f)) continue
        expect(readFileSync(new URL(`${dir}/${f}`, root), 'utf8'), f).not.toMatch(/[?&]token=/)
      }
    }
  })
})
