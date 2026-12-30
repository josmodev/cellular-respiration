// Bildene av ekte snitt (content/micrographs/) ved siden av tegningene.
import { readdirSync, readFileSync } from 'node:fs'
import { createRawSnippet } from 'svelte'
import { render } from 'svelte/server'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { loadExam } from '../src/exam/load'
import ExamTaskPanel from '../src/exam/ui/ExamTaskPanel.svelte'
import HistologyDetail from '../src/map/panel/HistologyDetail.svelte'
import { loadMicrographs, parseMicrographs, photosOf } from '../src/micrograph/load'
import { DRAWINGS } from '../src/micrograph/schema'
import { MICROGRAPH_UI } from '../src/micrograph/text'
import Micrographs from '../src/micrograph/ui/Micrographs.svelte'
import { loadGraph } from '../src/model/load'
import { loadTissues } from '../src/tissue/load'
import { makeRound } from '../src/tissue/quiz'
import TissuePractice from '../src/tissue/ui/TissuePractice.svelte'
import TissueView from '../src/views/TissueView.svelte'

const { photos, problems } = loadMicrographs()
const { graph } = loadGraph()
const entries = loadTissues().tissues.flatMap((tissue) => tissue.entries)
const drawing = createRawSnippet(() => ({ render: () => '<i>tegningen</i>' }))
const shown = (body: string) => [...body.matchAll(/snitt\/([a-z0-9-]+)\.jpg/g)].map((m) => m[1])

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('bilder av ekte snitt', () => {
  test('innholdet er lest uten feil', () => {
    expect(problems).toEqual([])
    expect(photos.length).toBeGreaterThan(0)
  })

  test('hver tegning har minst ett bilde som kan vises før man har svart', () => {
    for (const figure of DRAWINGS) expect(photosOf(figure, false).length, figure).toBeGreaterThan(0)
  })

  test('et bilde står enten før eller etter svaret ved samme tegning, og bokstavene er unike', () => {
    for (const photo of photos) {
      const all = [...photo.figures, ...photo.after]
      expect(new Set(all).size, photo.id).toBe(all.length)
      const marks = photo.marks.map((mark) => mark.at)
      expect(new Set(marks).size, photo.id).toBe(marks.length)
      expect(photo.source.loc, photo.id).toBeTruthy()
    }
  })

  test('feil meldes: ukjent kilde, gjentatt id, ukjent tegning og et bilde uten tegning', () => {
    const photo = (rest: string, id = 'a') =>
      `- { id: ${id}, title: x, ${rest}, source: { source: histology-course-guide } }\n`
    const codes = (text: string) =>
      parseMicrographs({ '/content/micrographs/x.yaml': text }, graph.sources).problems.map(
        (problem) => problem.code,
      )
    const ok = photo('figures: [osteon]')
    expect(codes(ok)).toEqual([])
    expect(codes(ok + ok)).toEqual(['duplicate-id'])
    expect(codes(ok.replace('histology-course-guide', 'finnes-ikke'))).toEqual([
      'unknown-reference',
    ])
    expect(codes(photo('figures: [finnes-ikke]'))).toContain('schema')
    expect(codes(photo('text: y'))).toContain('schema')
    expect(codes('- id: [')).toContain('yaml-syntax')
  })

  test('med svaret: tittel, fasit til bokstavene, kilde og alle bildene', () => {
    const { body } = render(Micrographs, { props: { figure: 'osteon', children: drawing } })
    const [first] = photosOf('osteon')
    expect(body).toContain('tegningen')
    expect(body).toContain(first.title)
    expect(body).toContain(first.credit)
    for (const mark of first.marks) expect(body).toContain(mark.name)
    for (const photo of photosOf('osteon')) expect(shown(body)).toContain(photo.id)
  })

  test('uten svaret: ett bilde, og verken tittel, kilde eller bilder som røper det', () => {
    for (const figure of DRAWINGS) {
      for (let seed = 0; seed < 4; seed++) {
        const { body } = render(Micrographs, {
          props: { figure, revealed: false, seed, children: drawing },
        })
        const [id, ...rest] = new Set(shown(body))
        expect(rest, figure).toEqual([])
        expect(
          photosOf(figure, false).map((photo) => photo.id),
          figure,
        ).toContain(id)
        expect(body).toContain(`alt="${MICROGRAPH_UI.asked}"`)
        for (const photo of photosOf(figure)) {
          expect(body, photo.id).not.toContain(photo.title)
          expect(body, photo.id).not.toContain(photo.credit)
        }
      }
    }
  })

  test('står ved tegningen på «Vev», i øvingen, i eksamensoppgavene og i «I mikroskopet»', () => {
    const overview = render(TissueView, { props: { graph, page: null } }).body
    for (const entry of entries) expect(shown(overview)).toContain(photosOf(entry.figure)[0].id)

    const seed = [...Array(50).keys()].find((s) => makeRound(entries, s)[0].kind === 'figure')!
    const practice = render(TissuePractice, { props: { entries, seed } }).body
    expect(shown(practice).length).toBeGreaterThan(0)

    const { content } = loadExam()
    for (const task of content.tasks.filter((t) => t.figure)) {
      const { body } = render(ExamTaskPanel, {
        props: { task, seed: 1, code: content.code, onanswer: () => {} },
      })
      expect(shown(body).length, task.id).toBeGreaterThan(0)
      for (const photo of photosOf(task.figure!)) expect(body, task.id).not.toContain(photo.credit)
    }
    for (const entry of graph.histology.values()) {
      const { body } = render(HistologyDetail, { props: { graph, entry } })
      expect(shown(body), entry.id).toContain(photosOf(entry.figure)[0].id)
    }
  })

  test('den publiserte versjonen viser tegningen alene og sier hvorfor', () => {
    vi.stubEnv('DEV', false)
    const { body } = render(Micrographs, { props: { figure: 'osteon', children: drawing } })
    expect(body).toContain('tegningen')
    expect(shown(body)).toEqual([])
    const view = render(TissueView, { props: { graph, page: null } }).body
    expect(shown(view)).toEqual([])
    expect(view).toContain(MICROGRAPH_UI.localOnly)
  })

  test('ingen kildefil importerer bildene, så de kan ikke havne i et bygg', () => {
    const root = new URL('../src/', import.meta.url)
    for (const f of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
      if (!/\.(ts|svelte)$/.test(f)) continue
      const code = readFileSync(new URL(f, root), 'utf8')
      expect(code, f).not.toMatch(
        /import\.meta\.glob[^(]*\(\s*'\/SkoleForelesninger[^']*\.\{?jpe?g/i,
      )
      expect(code, f).not.toMatch(/import[^\n]*\.jpe?g'/i)
    }
    expect(readFileSync(new URL('../.gitignore', import.meta.url), 'utf8')).toContain(
      'SkoleForelesninger',
    )
  })
})
