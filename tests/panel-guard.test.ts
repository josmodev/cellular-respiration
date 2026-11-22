// Informasjonspanelet røper ikke det som er skjult (design/SPEC.md 3.2, «Skjult navn i selvtest»).
// Skrevet før panelet ble bygget om, og grønn mot det gamle panelet: det nye skal holde
// tilbake minst det samme. Gjelder «Skjul navn», øvingsmaskene (trinn 2–4, eksamenssett,
// knutepunkter) og reisen med «Spør meg først».
//
// Panelet rendres på tjenersiden (svelte/server) med det ekte innholdet. Navnene hentes fra
// maskeindeksen (norsk, engelsk, forkortelse og synonymer), så testen følger innholdet.
import { render } from 'svelte/server'
import { afterEach, describe, expect, test } from 'vitest'
import DetailPanel from '../src/map/DetailPanel.svelte'
import { pathwaySteps, producersOf, consumersOf } from '../src/model/graph'
import { loadGraph } from '../src/model/load'
import { maskIndex, recipeMask } from '../src/quiz/maskIndex'
import { loadQuiz } from '../src/quiz/load'
import { app, type EntityRef } from '../src/store/app.svelte'
import { journey } from '../src/store/journey.svelte'

const { graph } = loadGraph()
journey.attach(graph)
const index = maskIndex(graph)
const THEME = loadQuiz().content.areas.find((area) => area.id === 'area-glycolysis')!.pathways

afterEach(() => {
  app.setMask(null)
  for (const group of ['enzymes', 'metabolites', 'routes', 'structures'] as const) {
    app.setHidden(group, false)
  }
  app.resetRevealed()
  app.select(null)
  app.setTrip(null)
})

/** Alle navnene en innføring har (norsk, engelsk, forkortelse, synonymer). */
function namesOf(group: 'enzymes' | 'metabolites' | 'routes', id: string): string[] {
  const names = index.names(group).get(id) ?? []
  expect(names.length, `${group}:${id}`).toBeGreaterThan(0)
  return [...names]
}

/** Teksten i panelet uten markup, med hvert element for seg (`>navn<`). */
function panel(ref: EntityRef | null, props: Record<string, unknown> = {}): string {
  app.select(ref)
  return render(DetailPanel, { props: { graph, ...props } }).body
}

/** Det synlige innholdet: uten attributter (aria-label, title) og kommentarer. */
function visibleText(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
}

/** Alt som kan røpe noe: synlig tekst og attributtene (skjermleser, verktøytips). */
function expectNone(html: string, names: readonly string[], what: string): void {
  const text = visibleText(html)
  // Id-er (data-id, «pyruvate») er teknikk, ikke tekst: et engelsk navn som er lik id-en, kan stå der.
  const ids = new Set([...html.matchAll(/data-[\w-]+="([^"]*)"/g)].map((m) => m[1]))
  for (const name of names) {
    expect(text.includes(name), `${what}: «${name}» står i teksten`).toBe(false)
    if (!ids.has(name)) {
      expect(html.includes(`"${name}"`), `${what}: «${name}» står i et attributt`).toBe(false)
    }
    expect(html.includes(`>${name}<`), `${what}: «${name}» står som element`).toBe(false)
  }
}

const reaction = (id: string) => graph.reactions.get(id)!
const enzymeOf = (id: string) => reaction(id).enzyme!
const mainOf = (id: string) => [
  ...new Set(
    reaction(id)
      .participants.filter((p) => p.role === 'main')
      .map((p) => p.m),
  ),
]
/** Navn som er lange nok til at de ikke står tilfeldig i annen tekst. */
const distinct = (names: readonly string[]) => names.filter((name) => name.length >= 5)

describe('«Skjul navn»: det valgte holdes tilbake', () => {
  test('enzymer skjult: et trinn viser ikke enzymet eller teksten om det', () => {
    app.setHidden('enzymes', true)
    for (const id of ['pfk1', 'hexokinase', 'pyruvate-dehydrogenase', 'citrate-synthase']) {
      const body = panel({ kind: 'reaction', id })
      expectNone(body, namesOf('enzymes', enzymeOf(id)), id)
      expect(body).not.toContain(reaction(id).core.oneLiner.slice(0, 40))
      for (const point of reaction(id).core.mustKnow) expect(body).not.toContain(point)
      // Det man kan gjøre: avsløre navnet.
      expect(body).toMatch(/Vis navnet|Vis navnene/)
    }
  })

  test('enzymer skjult: enzymet valgt direkte viser ikke navnet sitt', () => {
    app.setHidden('enzymes', true)
    const body = panel({ kind: 'enzyme', id: enzymeOf('pfk1') })
    expectNone(body, namesOf('enzymes', enzymeOf('pfk1')), 'pfk1-enzyme')
  })

  test('stoffer skjult: et trinn viser ikke hovedstoffene', () => {
    app.setHidden('metabolites', true)
    const body = panel({ kind: 'reaction', id: 'pfk1' })
    for (const m of mainOf('pfk1')) expectNone(body, distinct(namesOf('metabolites', m)), m)
    expect(body).not.toContain(reaction('pfk1').core.oneLiner.slice(0, 40))
  })

  test('stoffer skjult: et hovedstoff viser ikke navnet, aliasene eller merknaden', () => {
    app.setHidden('metabolites', true)
    for (const id of ['pyruvate', 'citrate', 'acetyl-coa']) {
      const metabolite = graph.metabolites.get(id)!
      const body = panel({ kind: 'metabolite', id })
      expectNone(body, distinct(namesOf('metabolites', id)), id)
      if (metabolite.note) expect(body).not.toContain(metabolite.note.slice(0, 40))
    }
  })

  test('veinavn skjult: veien viser ikke navnet eller sammendraget', () => {
    app.setHidden('routes', true)
    for (const id of ['glycolysis', 'tca-cycle']) {
      const pathway = graph.pathways.get(id)!
      const body = panel({ kind: 'pathway', id })
      expectNone(body, distinct(namesOf('routes', id)), id)
      if (pathway.summary) expect(body).not.toContain(pathway.summary.slice(0, 40))
    }
  })
})

describe('«Skjul navn»: andre navn i et panel som vises', () => {
  test('ATP med enzymer skjult: radene «Dannes av» og «Brukes av» viser ikke enzymene', () => {
    app.setHidden('enzymes', true)
    const body = panel({ kind: 'metabolite', id: 'atp' })
    const steps = [...producersOf(graph, 'atp'), ...consumersOf(graph, 'atp')]
    expect(steps.length).toBeGreaterThan(4)
    for (const step of steps) {
      if (!step.enzyme) continue
      for (const name of namesOf('enzymes', step.enzyme)) {
        expect(body.includes(`>${name}<`), `${step.id}: ${name}`).toBe(false)
      }
    }
  })

  test('ATP med stoffer skjult: trinn som nevner et skjult hovedstoff, står uten reaksjonsnavn', () => {
    app.setHidden('metabolites', true)
    const body = panel({ kind: 'metabolite', id: 'atp' })
    const steps = [...producersOf(graph, 'atp'), ...consumersOf(graph, 'atp')]
    for (const step of steps) {
      const hides = step.participants.some(
        (p) => p.role === 'main' && app.isHidden('metabolites', p.m),
      )
      if (!hides) continue
      expect(visibleText(body).includes(step.name.nb), step.id).toBe(false)
    }
  })

  test('glykolysen med enzymer skjult: trinnene og sammendraget røper ikke enzymene', () => {
    app.setHidden('enzymes', true)
    const pathway = graph.pathways.get('glycolysis')!
    const body = panel({ kind: 'pathway', id: 'glycolysis' })
    for (const step of pathwaySteps(graph, 'glycolysis')) {
      if (!step.enzyme) continue
      for (const name of namesOf('enzymes', step.enzyme.id)) {
        expect(body.includes(`>${name}<`), name).toBe(false)
      }
    }
    expect(body).not.toContain(pathway.summary!.slice(0, 40))
  })

  test('glykolysen med stoffer skjult: nettolikningen har blanke ruter for hovedstoffene', () => {
    app.setHidden('metabolites', true)
    const body = panel({ kind: 'pathway', id: 'glycolysis' })
    for (const id of ['glucose', 'pyruvate']) {
      expect(body.includes(`>${graph.metabolites.get(id)!.name.nb}<`), id).toBe(false)
    }
  })

  test('cytosol med enzymer og stoffer skjult: transporttrinnene står uten navn', () => {
    app.setHidden('enzymes', true)
    app.setHidden('metabolites', true)
    for (const id of ['cytosol', 'inner-mitochondrial-membrane']) {
      const body = panel({ kind: 'compartment', id })
      for (const step of graph.reactions.values()) {
        const hides =
          (step.enzyme && app.isHidden('enzymes', step.enzyme)) ||
          step.participants.some((p) => p.role === 'main' && app.isHidden('metabolites', p.m))
        if (!hides) continue
        expect(body.includes(`>${step.name.nb}<`), `${id}: ${step.id}`).toBe(false)
      }
    }
  })

  test('PFK-1 med stoffene avslørt, men sitrat skjult: reguleringen nevner ikke sitrat', () => {
    app.setHidden('metabolites', true)
    for (const m of mainOf('pfk1')) app.reveal('metabolites', m)
    const body = panel({ kind: 'reaction', id: 'pfk1' })
    expect(app.isHidden('metabolites', 'citrate')).toBe(true)
    // «Må kunne» er fritekst og står som før; navnet som regulator (lenke, merke) gjør det ikke.
    for (const name of namesOf('metabolites', 'citrate')) {
      expect(body.includes(`>${name}<`), name).toBe(false)
    }
    const note = reaction('pfk1').regulation.find((r) => r.by === 'citrate')!.note
    expect(body).not.toContain(note.slice(0, 40))
  })

  test('AMP (bare regulator) med enzymer skjult: trinnene AMP regulerer, står uten enzymnavn', () => {
    app.setHidden('enzymes', true)
    const body = panel({ kind: 'metabolite', id: 'amp' })
    let checked = 0
    for (const step of graph.reactions.values()) {
      if (!step.enzyme || !step.regulation.some((r) => r.by === 'amp')) continue
      for (const name of namesOf('enzymes', step.enzyme)) {
        expect(body.includes(`>${name}<`), `${step.id}: ${name}`).toBe(false)
      }
      checked++
    }
    expect(checked).toBeGreaterThan(0)
  })
})

describe('øvingsmaskene', () => {
  const recipes = ['stage-2c', 'stage-4', 'exam-set'] as const

  for (const recipe of recipes) {
    test(`${recipe}: trinnene i temaet viser ikke enzymet eller stoffene`, () => {
      app.setMask(recipeMask(graph, recipe, THEME))
      for (const id of ['hexokinase', 'pfk1', 'pyruvate-kinase']) {
        const enzyme = enzymeOf(id)
        expect(app.isHidden('enzymes', enzyme), `${recipe} ${id}`).toBe(true)
        const body = panel({ kind: 'reaction', id })
        expectNone(body, namesOf('enzymes', enzyme), `${recipe} ${id}`)
        for (const m of mainOf(id)) {
          if (!app.isHidden('metabolites', m)) continue
          expectNone(body, distinct(namesOf('metabolites', m)), `${recipe} ${id} ${m}`)
        }
        expect(body).not.toContain(reaction(id).core.oneLiner.slice(0, 40))
      }
    })
  }

  test('stage-2c: et hovedstoff i temaet viser ikke navnet sitt', () => {
    app.setMask(recipeMask(graph, 'stage-2c', THEME))
    for (const id of ['glucose', 'fructose-6-phosphate']) {
      expect(app.isHidden('metabolites', id)).toBe(true)
      expectNone(panel({ kind: 'metabolite', id }), distinct(namesOf('metabolites', id)), id)
    }
  })

  test('knutepunktene (veinavn skjult): veien i temaet viser ikke navnet', () => {
    app.setMask(recipeMask(graph, 'hubs', THEME))
    expect(app.isHidden('routes', 'glycolysis')).toBe(true)
    const body = panel({ kind: 'pathway', id: 'glycolysis' })
    expectNone(body, distinct(namesOf('routes', 'glycolysis')), 'glycolysis')
  })
})

describe('reisen med «Spør meg først»', () => {
  const ask = (step: string) => {
    app.setTrip({
      id: 'glucose',
      step,
      choices: { oxygen: 'aerobic', shuttle: 'g3p' },
      recall: true,
    })
    expect(journey.asking).toBe(true)
    return panel(null, { journeyMode: true, narrow: false })
  }

  test('loggen i panelet røper ikke veien trinnet står i', () => {
    expect(ask('pyruvate-dehydrogenase')).not.toContain(
      graph.pathways.get('pyruvate-oxidation')!.name.nb,
    )
    expect(ask('complex-ii')).not.toContain(graph.pathways.get('oxphos-succinate')!.name.nb)
  })

  test('loggen i panelet røper ikke enzymet trinnet spør om', () => {
    for (const id of ['pfk1', 'pyruvate-dehydrogenase']) {
      const body = ask(id)
      for (const name of namesOf('enzymes', enzymeOf(id))) {
        expect(body.includes(`>${name}<`), `${id}: ${name}`).toBe(false)
      }
    }
  })
})
