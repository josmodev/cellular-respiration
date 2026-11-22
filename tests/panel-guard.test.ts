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
import { isStationMetabolite } from '../src/map/panel/selftest'
import { nameTerm } from '../src/model/names'
import type { Name } from '../src/model/schema'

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

// De nye visningene i panelet setter navn sammen i løpende tekst («per glukose», «Også kalt
// A, B», «A · B» i utdrag). Et søk etter `>navn<` finner ikke det, så her søkes det med
// ordgrenser i den synlige teksten og attributtene til hodet, flisene, regnestykket,
// bildeteksten under likningen og utdragene i de lukkede seksjonene. Sveipet går over alle
// veier og trinn under «Skjul navn» og under maskene i to temaer.
describe('de nye visningene: hode, fliser, regnestykke og utdrag', () => {
  const AREAS = loadQuiz().content.areas.filter((area) =>
    ['area-glycolysis', 'area-oxphos'].includes(area.id),
  )
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const decode = (s: string) =>
    s
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&')

  /** Bitene av panelet som er nye: hodet (uten tittelen), flisene, regnestykket, utdragene. */
  function newViews(html: string): string {
    const clean = html.replace(/<!--[\s\S]*?-->/g, '')
    const pieces = [
      ...clean.matchAll(/<header class="ip-head[\s\S]*?<\/header>/g),
      ...clean.matchAll(/<ul class="ip-tiles[\s\S]*?<\/ul>/g),
      ...clean.matchAll(/<div class="ip-calc"[\s\S]*?<\/table>/g),
      ...clean.matchAll(/<p class="ip-eq-caption[\s\S]*?<\/p>/g),
      ...clean.matchAll(/<span class="ip-sec-summary">[\s\S]*?<\/span>/g),
    ].map((m) => m[0])
    // Tittelen er det valgte selv: der står «skjult for selvtest»-panelet (testene over).
    const text = pieces.join(' ').replace(/<h2 class="ip-title[\s\S]*?<\/h2>/g, ' ')
    const attrs = [...text.matchAll(/\s(?:title|aria-label|alt)="([^"]*)"/g)].map((m) => m[1])
    return decode([text.replace(/<[^>]+>/g, ' '), ...attrs].join(' | ')).replace(/\s+/g, ' ')
  }

  /** Alle navnene som er skjult nå (minst fire tegn), som ordgrense-uttrykk. */
  function hiddenNames(): { key: string; re: RegExp }[] {
    const out: { key: string; re: RegExp }[] = []
    for (const group of ['enzymes', 'metabolites', 'routes'] as const) {
      for (const [id, names] of index.names(group)) {
        if (!app.isHidden(group, id)) continue
        if (group === 'metabolites' && !app.mask && !isStationMetabolite(graph, id)) continue
        for (const name of names) {
          if (name.length < 4) continue
          const re = new RegExp(`(?<![\\p{L}\\p{N}])${escape(name)}(?![\\p{L}\\p{N}])`, 'u')
          out.push({ key: `${group}:${id}:${name}`, re })
        }
      }
    }
    return out
  }

  function ownNames(ref: EntityRef): string[] {
    const names: Name[] = []
    if (ref.kind === 'pathway') names.push(graph.pathways.get(ref.id)!.name)
    if (ref.kind === 'reaction') {
      const r = reaction(ref.id)
      names.push(r.name)
      if (r.enzyme) names.push(graph.enzymes.get(r.enzyme)!.name)
    }
    const out = names.flatMap((name) => [name.nb, nameTerm(name) ?? ''])
    for (const pathway of graph.pathways.values()) {
      if (!app.isHidden('routes', pathway.id)) out.push(pathway.name.nb)
    }
    return out.filter((s) => s.length > 0).sort((a, b) => b.length - a.length)
  }

  const scenarios: [string, () => void][] = [
    ['enzymer skjult', () => app.setHidden('enzymes', true)],
    ['stoffer skjult', () => app.setHidden('metabolites', true)],
    ['veinavn skjult', () => app.setHidden('routes', true)],
    ...AREAS.flatMap((area) =>
      (['stage-2c', 'stage-4', 'hubs'] as const).map((recipe): [string, () => void] => [
        `${recipe} i ${area.id}`,
        () => app.setMask(recipeMask(graph, recipe, area.pathways)),
      ]),
    ),
  ]

  for (const [name, setup] of scenarios) {
    test(`${name}: ingen skjulte navn i veier og trinn`, () => {
      setup()
      const hidden = hiddenNames()
      expect(hidden.length).toBeGreaterThan(0)
      const leaks: string[] = []
      const refs: EntityRef[] = [
        ...[...graph.pathways.keys()].map((id): EntityRef => ({ kind: 'pathway', id })),
        ...[...graph.reactions.keys()].map((id): EntityRef => ({ kind: 'reaction', id })),
      ]
      for (const ref of refs) {
        let text = newViews(panel(ref))
        // Det panelet viste før også: elementets eget navn og fagterm, reaksjonsnavnet under
        // enzymet og navnene på veiene i overlinjen som ikke er skjult. Testene over dekker dem.
        for (const allowed of ownNames(ref)) text = text.split(allowed).join(' ')
        for (const h of hidden) if (h.re.test(text)) leaks.push(`${ref.kind}:${ref.id} ${h.key}`)
      }
      expect(leaks).toEqual([])
    })
  }

  test('glykolysen med stoffer skjult: «per glukose» og flisenes stoffnavn står ikke', () => {
    app.setHidden('metabolites', true)
    const text = visibleText(panel({ kind: 'pathway', id: 'glycolysis' }))
    expect(text).not.toMatch(/per glukose/i)
    expect(text).not.toMatch(/Per glukose/)
  })

  test('PDH-veien med enzymer skjult: aliasene står bak «Vis teksten likevel»', () => {
    app.setHidden('enzymes', true)
    const pathway = graph.pathways.get('pyruvate-oxidation')!
    expect(pathway.name.aliases.length).toBeGreaterThan(0)
    const body = panel({ kind: 'pathway', id: 'pyruvate-oxidation' })
    // Fasen «PDH-komplekset» i trinnlisten stod også i det gamle panelet; aliaslinjen er ny.
    expect(visibleText(body)).not.toContain(pathway.name.aliases.join(', '))
    expect(visibleText(body)).not.toContain('pyruvatdehydrogenasekomplekset')
    expect(body).toContain('Vis teksten likevel')
    // Uten selvtest står aliasene i hodet.
    app.setHidden('enzymes', false)
    const open = visibleText(panel({ kind: 'pathway', id: 'pyruvate-oxidation' }))
    for (const alias of pathway.name.aliases) expect(open).toContain(alias)
  })
})
