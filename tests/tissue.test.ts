// «Vev»: innholdet, tallene i figurene, øvingen, adressene og de lokale snittlenkene.
import { render } from 'svelte/server'
import { describe, expect, test } from 'vitest'
import { loadGraph } from '../src/model/load'
import { formatRoute, parseHash } from '../src/store/route'
import { loadTissues, parseTissues } from '../src/tissue/load'
import { makeRound } from '../src/tissue/quiz'
import { TISSUE_FIGURES } from '../src/tissue/schema'
import { parseSlideLinks } from '../src/tissue/slides'
import TissueDetail from '../src/tissue/ui/TissueDetail.svelte'
import TissueFigure, { TISSUE_MARKS } from '../src/tissue/ui/TissueFigure.svelte'
import TissuePractice from '../src/tissue/ui/TissuePractice.svelte'
import TissueView from '../src/views/TissueView.svelte'

const { tissues, problems } = loadTissues()
const { graph } = loadGraph()
const entries = tissues.flatMap((tissue) => tissue.entries)
const types = entries.filter((entry) => entry.group === 'type')

describe('Vev', () => {
  test('innholdet er lest uten feil, og alt er utkast med kilde', () => {
    expect(problems).toEqual([])
    expect(entries.length).toBeGreaterThan(0)
    for (const { id, review } of [...tissues, ...entries]) {
      expect(review.status, id).toBe('draft')
      expect(review.sources.length, id).toBeGreaterThan(0)
    }
  })

  test('feil i innholdet meldes: ukjent kilde, skrivefeil i en nøkkel og ugyldig YAML', () => {
    const file = `id: x
name: { nb: x, en: x }
lead: x
traits: [x]
review: { status: draft, sources: [{ source: finnes-ikke }] }
entries:
  - { id: epi-x, group: type, name: { nb: x, en: x }, fit: x, figure: transitional,
      found: [{ place: x }], lookFor: [{ name: x, text: x }],
      question: { prompt: x, answer: x }, review: { status: draft } }
`
    const codes = (text: string) =>
      parseTissues({ '/content/tissue/x.yaml': text }, new Set()).problems.map((p) => p.code)
    expect(codes(file)).toEqual(['unknown-reference'])
    expect(codes(file.replace('lead:', 'leed:'))).toContain('schema')
    expect(codes('id: [')).toContain('yaml-syntax')
  })

  test('hver figur brukes én gang og har ett tall per punkt, inne i tegningen', () => {
    expect(entries.map((entry) => entry.figure).sort()).toEqual([...TISSUE_FIGURES].sort())
    for (const entry of entries) {
      const marks = TISSUE_MARKS[entry.figure]
      expect(marks.length, entry.id).toBe(entry.lookFor.length)
      for (const [x, y] of marks) {
        expect(x > 10 && x < 310 && y > 10 && y < 210, entry.id).toBe(true)
      }
    }
  })

  test('et sted det spørres om, passer bare for én type', () => {
    const places = types.flatMap((entry) => entry.found.filter((f) => f.ask).map((f) => f.place))
    expect(new Set(places).size).toBe(places.length)
  })

  test('en runde har ti oppgaver med fasiten blant fire ulike valg', () => {
    for (let seed = 0; seed < 50; seed++) {
      const round = makeRound(entries, seed)
      expect(round.length).toBe(10)
      for (const task of round) {
        expect(task.options).toContain(task.entry)
        expect(new Set(task.options).size).toBe(4)
        expect(task.options.every((option) => option.group === 'type')).toBe(true)
      }
      expect(new Set(round.map((t) => `${t.kind} ${t.place ?? t.entry.id}`)).size).toBe(10)
    }
    expect(makeRound(entries, 7)).toEqual(makeRound(entries, 7))
  })

  test('øvingen røper ikke svaret i teksten til tegningen', () => {
    const seed = [...Array(50).keys()].find((s) => makeRound(entries, s)[0].kind === 'figure')!
    const { body } = render(TissuePractice, { props: { entries, seed } })
    const [task] = makeRound(entries, seed)
    expect(/aria-label="([^"]*)"/.exec(body)?.[1]).not.toContain(task.entry.name.nb)
    expect(body).not.toContain(task.entry.fit)
    expect(body).not.toContain('class="mark')
  })

  test('siden for en type holder svaret tilbake, og oversikten lenker til alle', () => {
    for (const entry of entries) {
      const { body } = render(TissueDetail, { props: { entry, sources: graph.sources } })
      expect(body, entry.id).toContain(entry.lookFor[0].name)
      expect(body, entry.id).not.toContain(entry.question.answer)
    }
    const { body } = render(TissueView, { props: { graph, page: null } })
    for (const entry of entries) expect(body).toContain(`href="#/vev/${entry.id}"`)
  })

  test('figuren viser tallene bare når den skal', () => {
    const draw = (marks: boolean) =>
      render(TissueFigure, { props: { figure: 'transitional', label: 'x', marks } }).body
    expect(draw(true)).toContain('>3</text>')
    expect(draw(false)).not.toContain('</text>')
  })

  test('adressene leses og skrives', () => {
    for (const hash of ['#/vev', '#/vev/ov', '#/vev/epi-transitional']) {
      expect(formatRoute(parseHash(hash))).toBe(hash)
    }
    expect(parseHash('#/vev/Ikke%20id')).toEqual({
      view: 'tissue',
      page: null,
      invalid: 'Ikke id',
    })
  })

  test('snittlenkene leses linje for linje, og bare https', () => {
    expect(
      parseSlideLinks(`# Tittel
- Snitt 9, galleblære I, kurs 3: https://example.org/#/a?b=c
- Snitt 10, luftrør, kurs 3: javascript:alert(1)
tekst`),
    ).toEqual([{ number: 9, name: 'galleblære I', url: 'https://example.org/#/a?b=c' }])
  })
})
