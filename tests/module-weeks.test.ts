// Ukevisningen («Moduluke»): feltet moduleWeek på kildene, utregningen av hvilke
// moduluker reaksjoner og veier hører til, overstyringen på en vei, valideringen,
// ukevalget i adressen og hva som tones ned på kartet.
//
// Moduluke er ukenummeret i blokken (10–30). Ingenting her handler om kalenderuker.
//
// Fikstur: oppdiktede stoffer a, b, c og d, og oppdiktede forelesninger. Ingen ekte
// biokjemi. Nederst står kontroller av det ekte innholdet under content/.
import { describe, expect, test } from 'vitest'
import { computeLayout } from '../src/derive/layout'
import {
  citedModuleWeeks,
  enzymeWeeks,
  matchedWeek,
  metaboliteWeeks,
  mostCited,
  pathwayInFilter,
  pathwaysInFilter,
  pathwayWeeks,
  reactionInFilter,
  reactionLitWeeks,
  reactionSourceWeeks,
  reactionWeeks,
  supportReactions,
  supportWeeks,
  type WeekFilter,
  weekIndex,
  weekMatches,
  type Weeks,
  weeksOf,
} from '../src/derive/moduleWeeks'
import { buildEdgeViews } from '../src/map/view'
import {
  freePart,
  litZoneLabel,
  placeTag,
  routeEmphasis,
  tagBox,
  weekArea,
  weekEdgeStates,
  weekMarks,
  weeksLabel,
  weekSummary,
  weekTag,
} from '../src/map/week'
import type { Graph } from '../src/model/graph'
import { buildFromFiles, classifyFile, loadGraph, type RawFiles } from '../src/model/load'
import { errorsOf, formatProblem, type Problem, warningsOf } from '../src/model/problem'
import { MODULE_WEEK_MAX, MODULE_WEEK_MIN, ModuleWeek, Pathway, Source } from '../src/model/schema'
import {
  formatRoute,
  formatWeekQuery,
  hasWeekQuery,
  parseHash,
  parseWeekQuery,
  withWeekQuery,
} from '../src/store/route'

/* ---------- fikstur ---------- */

const SOURCES = `
- id: lec-first
  kind: lecture
  citation: Forelesning «Første», moduluke 13, høsten 2026.
  moduleWeek: 13
- id: lec-second
  kind: lecture
  citation: >-
    Forelesning «Andre», en lang henvisning som brytes slik at ukenummeret havner på
    neste linje: moduluke
    14, høsten 2026.
  moduleWeek: 14
  short: Forelesning «Andre», moduluke 14
- id: lec-support
  kind: lecture
  citation: Forelesning «Støtte», moduluke 12.
  moduleWeek: 12
- { id: test-book, kind: textbook, citation: Oppdiktet testbok }
`

const COMPARTMENTS = `
- id: outside
  name: { nb: utsiden, en: outside }
  kind: space
- id: wall
  name: { nb: veggen, en: wall }
  kind: membrane
  separates: [outside, inside]
- id: inside
  name: { nb: innsiden, en: inside }
  kind: space
  parent: outside
`

const METABOLITES = `
- { id: a, name: { nb: a, en: a }, kind: main, carbons: 2 }
- { id: b, name: { nb: b, en: b }, kind: main, carbons: 2 }
- id: c
  name: { nb: c, en: c }
  kind: main
  carbons: 2
  review: { status: draft, sources: [{ source: lec-second }] }
- { id: d, name: { nb: d, en: d }, kind: main, carbons: 2 }
- { id: charged, name: { nb: ladet, en: charged }, kind: currency }
`

const ENZYMES = `
- id: carrier-enzyme
  name: { nb: bæreren, en: carrier }
  kind: transporter
  review: { status: draft, sources: [{ source: lec-second }] }
- id: example-enzyme
  name: { nb: eksempelenzymet, en: example enzyme }
  kind: enzyme
  review: { status: draft, sources: [{ source: test-book }] }
- id: sourceless-enzyme
  name: { nb: enzymet uten egne kilder, en: sourceless enzyme }
  kind: enzyme
  review: { status: draft }
`

const REACTIONS = `
- id: ab
  name: { nb: a til b, en: a to b }
  enzyme: sourceless-enzyme
  compartment: inside
  participants:
    - { m: a, side: in, role: main }
    - { m: charged, side: in, role: co }
    - { m: b, side: out, role: main }
  reversible: false
  core: { oneLiner: Første trinn. }
  review: { status: draft, sources: [{ source: lec-first, loc: 's. 1' }] }

# Hovedkilden står først. De to senere henvisningene er kryssreferanser.
- id: bc
  name: { nb: b til c, en: b to c }
  enzyme: null
  compartment: inside
  participants:
    - { m: b, side: in, role: main }
    - { m: c, side: out, role: main }
  reversible: true
  core: { oneLiner: Andre trinn. }
  review:
    status: draft
    sources:
      - { source: lec-first }
      - { source: lec-second, loc: 's. 4' }
      - { source: lec-second, loc: 's. 9' }

- id: cd
  name: { nb: c til d, en: c to d }
  enzyme: null
  compartment: inside
  participants:
    - { m: c, side: in, role: main }
    - { m: d, side: out, role: main }
  reversible: false
  core: { oneLiner: Tredje trinn. }
  review: { status: draft, sources: [{ source: lec-second }, { source: lec-first }] }

# Viser til en forelesning fra støtteuken (moduluke 12) som eksempel.
- id: da
  name: { nb: d til a, en: d to a }
  enzyme: example-enzyme
  compartment: inside
  participants:
    - { m: d, side: in, role: main }
    - { m: a, side: out, role: main }
  reversible: false
  core: { oneLiner: Fjerde trinn. }
  review: { status: draft, sources: [{ source: test-book }, { source: lec-first }, { source: lec-support }] }

# Ingen egne forelesninger: uken kommer fra enzymet. Frakter noe over veggen.
- id: move-a
  name: { nb: a inn over veggen, en: a across the wall }
  enzyme: carrier-enzyme
  compartment: wall
  participants:
    - { m: a, side: in, role: main, at: outside }
    - { m: a, side: out, role: main, at: inside }
  reversible: true
  flags: [transport]
  core: { oneLiner: Flytter a fra utsiden til innsiden. }
  review: { status: draft, sources: [{ source: test-book }] }

# Ingen forelesning noe sted.
- id: loose
  name: { nb: løst trinn, en: loose step }
  enzyme: null
  compartment: inside
  participants:
    - { m: d, side: in, role: main }
    - { m: b, side: out, role: main }
  reversible: true
  core: { oneLiner: Et trinn uten forelesning. }
  review: { status: draft }
`

const PATHWAYS = `
- id: down
  name: { nb: nedover, en: downward }
  status: active
  compartments: [inside]
  per: a
  steps:
    - { reaction: ab }
    - { reaction: bc }
  net: { a: -1, c: 1, charged: -1 }
  review: { status: draft, sources: [{ source: lec-first }] }

# Egne kilder: den første forelesningen avgjør, selv om de fleste trinnene er fra uke 13.
- id: onward
  name: { nb: videre, en: onward }
  status: drafted
  compartments: [inside]
  steps:
    - { reaction: ab }
    - { reaction: bc }
    - { reaction: cd }
  net: { a: -1, d: 1, charged: -1 }
  review: { status: draft, sources: [{ source: lec-second }, { source: lec-first }] }

# Ingen egne kilder: flest trinn har uke 13.
- id: by-steps
  name: { nb: etter trinnene, en: by steps }
  status: drafted
  steps:
    - { reaction: ab }
    - { reaction: bc }
    - { reaction: cd }
  net: { a: -1, d: 1, charged: -1 }
  review: { status: draft }

# Ett trinn fra hver uke: den tidligste vinner.
- id: tied
  name: { nb: likt, en: tied }
  status: drafted
  steps:
    - { reaction: cd, dir: forward }
    - { reaction: da }
  net: { c: -1, a: 1 }
  review: { status: draft }

- id: overridden
  name: { nb: overstyrt, en: overridden }
  status: drafted
  steps:
    - { reaction: cd }
  net: { c: -1, d: 1 }
  moduleWeeks:
    primary: 14
    also: [15]
    note: Bygger på et oppdiktet ark og må bekreftes.
  review: { status: draft, sources: [{ source: lec-second }] }

- id: planned-later
  name: { nb: planlagt senere, en: planned later }
  status: planned
  moduleWeeks: { primary: 15, note: Står i blokkplanen. }
  review: { status: draft }

- id: planned-unknown
  name: { nb: planlagt uten uke, en: planned without week }
  status: planned
  review: { status: draft }

- id: loose-path
  name: { nb: løs vei, en: loose path }
  status: drafted
  topology: branched
  steps:
    - { reaction: loose }
  net: { d: -1, b: 1 }
  review: { status: draft }
`

const WEEKS = `
- week: 11
  title: Vegger
  role: support
  note: Støtteuke uten veier.
  marks:
    compartments: [wall]
    reactionFlags: [transport]
- week: 12
  title: Eksempler
  role: support
  link: kinetics
- week: 13
  title: Første uke
  role: core
- week: 16
  title: Uten innhold
  role: core
  note: Ingenting er lagt inn.
`

const LAYOUT_DOWN = `
pathway: down
origin: [100, 100]
template: { kind: linear, spacing: 160 }
chain: [a, b, c]
ports:
  - { from: c, toPathway: onward, at: [200, 320], label: videre }
`

const WORLD = `
size: [1000, 800]
compartments:
  outside: { rect: [0, 0, 1000, 800] }
  inside: { rect: [100, 0, 800, 800] }
  wall: { rect: [100, 0, 800, 800] }
zones:
  - { pathway: down, rect: [0, 0, 400, 800] }
  - { pathway: onward, rect: [400, 0, 200, 300] }
  - { pathway: planned-later, rect: [400, 300, 200, 300] }
  - { pathway: planned-unknown, rect: [600, 0, 200, 300] }
`

function fixture(overrides: RawFiles = {}): RawFiles {
  return {
    'content/sources.yaml': SOURCES,
    'content/compartments.yaml': COMPARTMENTS,
    'content/metabolites.yaml': METABOLITES,
    'content/enzymes.yaml': ENZYMES,
    'content/reactions.yaml': REACTIONS,
    'content/pathways.yaml': PATHWAYS,
    'content/module-weeks.yaml': WEEKS,
    'layout/world.yaml': WORLD,
    'layout/down.yaml': LAYOUT_DOWN,
    ...overrides,
  }
}

const built = buildFromFiles(fixture())
const graph = built.graph
const map = computeLayout(graph)

const summary = (problems: readonly Problem[]) =>
  problems.map((p) => `${p.severity} ${p.code} ${p.entity}`)

function reaction(g: Graph, id: string) {
  const found = g.reactions.get(id)
  if (!found) throw new Error(`reaksjonen «${id}» finnes ikke`)
  return found
}

function pathway(g: Graph, id: string) {
  const found = g.pathways.get(id)
  if (!found) throw new Error(`veien «${id}» finnes ikke`)
  return found
}

/** Det som betyr noe i en utregning, uten kildeobjektene. */
function brief(weeks: Weeks) {
  return {
    primary: weeks.primary,
    also: weeks.also,
    cited: weeks.cited,
    basis: weeks.basis,
    sources: weeks.sources.map((source) => source.id),
  }
}

const only = (week: number): WeekFilter => ({ week, mode: 'only' })
const upTo = (week: number): WeekFilter => ({ week, mode: 'upto' })

/* ---------- skjema ---------- */

describe('skjema: moduleWeek på kilder og moduleWeeks på veier', () => {
  const source = { id: 'x', kind: 'lecture', citation: 'Forelesning, moduluke 13' }

  test('blokken går fra moduluke 10 til 30', () => {
    expect([MODULE_WEEK_MIN, MODULE_WEEK_MAX]).toEqual([10, 30])
  })

  test('moduleWeek er valgfritt og må være et heltall fra 10 til 30', () => {
    expect(Source.safeParse(source).success).toBe(true)
    for (const week of [10, 13, 30]) {
      expect(Source.safeParse({ ...source, moduleWeek: week }).success, String(week)).toBe(true)
    }
    for (const week of [9, 31, 47, 13.5, '13', -1]) {
      expect(Source.safeParse({ ...source, moduleWeek: week }).success, String(week)).toBe(false)
    }
  })

  test('en kalenderuke (47) blir avvist med en melding som sier moduluke', () => {
    const parsed = Source.safeParse({ ...source, moduleWeek: 47 })
    expect(parsed.error?.issues[0].message).toContain('moduluke er et tall fra 10 til 30')
  })

  const base = {
    id: 'p',
    name: { nb: 'p', en: 'p' },
    status: 'planned',
    review: { status: 'draft' },
  }

  test('moduleWeeks krever primary og note, og also er valgfritt', () => {
    const ok = Pathway.safeParse({ ...base, moduleWeeks: { primary: 14, note: 'Fra arket.' } })
    expect(ok.success && ok.data.moduleWeeks).toEqual({ primary: 14, also: [], note: 'Fra arket.' })
    expect(Pathway.safeParse({ ...base, moduleWeeks: { primary: 14 } }).success).toBe(false)
    expect(Pathway.safeParse({ ...base, moduleWeeks: { also: [15], note: 'x' } }).success).toBe(
      false,
    )
    expect(Pathway.safeParse({ ...base, moduleWeeks: { primary: 9, note: 'x' } }).success).toBe(
      false,
    )
  })

  test('also kan ikke gjenta primary eller ha samme uke to ganger', () => {
    const repeat = Pathway.safeParse({
      ...base,
      moduleWeeks: { primary: 14, also: [14], note: 'x' },
    })
    expect(repeat.error?.issues.map((issue) => issue.message)).toEqual([
      'moduluke 14 står allerede som primary',
    ])
    const twice = Pathway.safeParse({
      ...base,
      moduleWeeks: { primary: 14, also: [15, 15], note: 'x' },
    })
    expect(twice.error?.issues.map((issue) => issue.message)).toEqual([
      'moduluke 15 står to ganger i also',
    ])
  })

  test('en moduluke i content/module-weeks.yaml har tema og rolle', () => {
    expect(ModuleWeek.safeParse({ week: 13, title: 'Tema', role: 'core' }).success).toBe(true)
    expect(ModuleWeek.safeParse({ week: 13, title: 'Tema' }).success).toBe(false)
    expect(ModuleWeek.safeParse({ week: 31, title: 'Tema', role: 'core' }).success).toBe(false)
    expect(
      ModuleWeek.safeParse({ week: 11, title: 'T', role: 'support', marks: { pathways: [] } })
        .success,
    ).toBe(false)
  })

  test('content/module-weeks.yaml leses som moduluker', () => {
    expect(classifyFile('content/module-weeks.yaml')).toEqual({ type: 'weeks' })
  })
})

/* ---------- tekst ---------- */

describe('citedModuleWeeks: «moduluke N» i en henvisning', () => {
  test('finner uken, også over et linjeskift og med stor forbokstav', () => {
    expect(citedModuleWeeks('Forelesning «Glykolyse», moduluke 13 (tema), høsten 2026.')).toEqual([
      13,
    ])
    expect(citedModuleWeeks('Thomas Küntziger, moduluke\n    14 (tema)')).toEqual([14])
    expect(citedModuleWeeks('Moduluke 12')).toEqual([12])
  })

  test('gir alle ukene i rekkefølge, uten duplikater', () => {
    expect(citedModuleWeeks('moduluke 14, repetert i moduluke 15 og moduluke 14')).toEqual([14, 15])
  })

  test('leser ikke «uke» alene, kalenderuker eller årstall som moduluke', () => {
    expect(citedModuleWeeks('uke 47, kalenderuke 48, høsten 2026, Uke 13')).toEqual([])
    expect(citedModuleWeeks('')).toEqual([])
  })
})

/* ---------- utregningen ---------- */

describe('reaksjoner: uken kommer fra kildene', () => {
  test('én forelesning gir én uke', () => {
    expect(brief(reactionSourceWeeks(graph, reaction(graph, 'ab')))).toEqual({
      primary: 13,
      also: [],
      cited: [],
      basis: 'sources',
      sources: ['lec-first'],
    })
  })

  test('den første forelesningen er hoveduken, også når en senere uke er sitert flere ganger', () => {
    expect(brief(reactionSourceWeeks(graph, reaction(graph, 'bc')))).toEqual({
      primary: 13,
      also: [],
      cited: [14],
      basis: 'sources',
      sources: ['lec-first', 'lec-second'],
    })
    expect(reactionSourceWeeks(graph, reaction(graph, 'cd')).primary).toBe(14)
    expect(reactionSourceWeeks(graph, reaction(graph, 'cd')).cited).toEqual([13])
  })

  test('kilder uten moduluke (lærebok) hoppes over', () => {
    const weeks = reactionSourceWeeks(graph, reaction(graph, 'da'))
    expect(weeks.primary).toBe(13)
    expect(weeks.cited).toEqual([12])
    expect(weeks.sources.map((source) => source.id)).toEqual(['lec-first', 'lec-support'])
  })

  test('uten egen forelesning brukes kildene til enzymet', () => {
    expect(brief(reactionSourceWeeks(graph, reaction(graph, 'move-a')))).toEqual({
      primary: 14,
      also: [],
      cited: [],
      basis: 'enzyme',
      sources: ['lec-second'],
    })
  })

  test('uten forelesning noe sted har reaksjonen ingen uke', () => {
    const weeks = reactionSourceWeeks(graph, reaction(graph, 'loose'))
    expect(brief(weeks)).toEqual({ primary: null, also: [], cited: [], basis: 'none', sources: [] })
    expect(weeksOf(weeks)).toEqual([])
  })

  test('kryssreferanser er ikke uker reaksjonen hører til', () => {
    expect(weeksOf(reactionWeeks(graph, reaction(graph, 'bc')))).toEqual([13])
  })
})

describe('veier: hoveduke, kryssreferanser og overstyring', () => {
  test('veiens første forelesning er hoveduken, selv om flest trinn er fra en annen uke', () => {
    expect(brief(pathwayWeeks(graph, pathway(graph, 'onward')))).toEqual({
      primary: 14,
      also: [],
      cited: [13],
      basis: 'sources',
      sources: ['lec-second', 'lec-first'],
    })
  })

  test('uten egne kilder: uken flest trinn har som hoveduke', () => {
    expect(brief(pathwayWeeks(graph, pathway(graph, 'by-steps')))).toEqual({
      primary: 13,
      also: [],
      cited: [14],
      basis: 'steps',
      sources: ['lec-first', 'lec-second'],
    })
  })

  test('står to uker likt blant trinnene, vinner den tidligste', () => {
    const weeks = pathwayWeeks(graph, pathway(graph, 'tied'))
    expect([weeks.primary, weeks.basis]).toEqual([13, 'steps'])
    expect(mostCited([14, 13])).toBe(13)
    expect(mostCited([13, 14])).toBe(13)
    expect(mostCited([14, 13, 14])).toBe(14)
    expect(mostCited([])).toBeNull()
  })

  test('unionen av ukene til trinnene står som kryssreferanser, ikke som uker veien hører til', () => {
    const weeks = pathwayWeeks(graph, pathway(graph, 'by-steps'))
    expect(weeks.cited).toEqual([14])
    expect(weeksOf(weeks)).toEqual([13])
  })

  test('moduleWeeks på veien overstyrer hoveduken, legger til uker og tar med notatet', () => {
    const weeks = pathwayWeeks(graph, pathway(graph, 'overridden'))
    expect(brief(weeks)).toEqual({
      primary: 14,
      also: [15],
      cited: [13],
      basis: 'override',
      // Veiens egne forelesninger. Trinnenes kilder er bare med når veien ikke har egne.
      sources: ['lec-second'],
    })
    expect(weeks.note).toBe('Bygger på et oppdiktet ark og må bekreftes.')
    expect(weeksOf(weeks)).toEqual([14, 15])
  })

  test('en planlagt vei får uken sin bare fra overstyringen', () => {
    expect(brief(pathwayWeeks(graph, pathway(graph, 'planned-later')))).toEqual({
      primary: 15,
      also: [],
      cited: [],
      basis: 'override',
      sources: [],
    })
    expect(pathwayWeeks(graph, pathway(graph, 'planned-unknown')).primary).toBeNull()
    expect(pathwayWeeks(graph, pathway(graph, 'loose-path')).basis).toBe('none')
  })

  test('trinnene i en overstyrt vei arver ukene, mens andre veier ikke smitter', () => {
    // cd er trinn i «overridden» (14, også 15) og i «onward», «by-steps» og «tied».
    expect(brief(reactionWeeks(graph, reaction(graph, 'cd')))).toEqual({
      primary: 14,
      also: [15],
      cited: [13],
      basis: 'sources',
      sources: ['lec-second', 'lec-first'],
    })
    // ab er trinn i «onward» (uke 14 etter veiens egne kilder), men hører fortsatt til 13.
    expect(weeksOf(reactionWeeks(graph, reaction(graph, 'ab')))).toEqual([13])
  })
})

describe('enzymer og metabolitter', () => {
  test('et enzym har uken fra egne kilder, ellers fra reaksjonene det katalyserer', () => {
    const enzyme = (id: string) => {
      const found = graph.enzymes.get(id)
      if (!found) throw new Error(id)
      return found
    }
    expect(brief(enzymeWeeks(graph, enzyme('carrier-enzyme')))).toEqual({
      primary: 14,
      also: [],
      cited: [],
      basis: 'sources',
      sources: ['lec-second'],
    })
    expect(brief(enzymeWeeks(graph, enzyme('sourceless-enzyme')))).toEqual({
      primary: 13,
      also: [],
      cited: [],
      basis: 'reactions',
      sources: ['lec-first'],
    })
    // Bare en lærebok som egen kilde: da avgjør reaksjonen (d til a, uke 13 og støtteuke 12).
    expect(enzymeWeeks(graph, enzyme('example-enzyme')).primary).toBe(13)
  })

  test('en metabolitt har uken fra egne kilder, ellers fra reaksjonene den er hovedstoff i', () => {
    const metabolite = (id: string) => {
      const found = graph.metabolites.get(id)
      if (!found) throw new Error(id)
      return found
    }
    expect(metaboliteWeeks(graph, metabolite('c')).basis).toBe('sources')
    expect(metaboliteWeeks(graph, metabolite('c')).primary).toBe(14)
    const b = metaboliteWeeks(graph, metabolite('b'))
    expect([b.primary, b.basis]).toEqual([13, 'reactions'])
    // En kofaktor er med overalt og får ingen uke fra reaksjonene.
    expect(metaboliteWeeks(graph, metabolite('charged')).primary).toBeNull()
  })
})

describe('støtteuker', () => {
  test('marks treffer trinn med flagget, og kompartmentene som er nevnt', () => {
    expect(supportWeeks(graph, reaction(graph, 'move-a'))).toEqual([11])
    expect(supportWeeks(graph, reaction(graph, 'ab'))).toEqual([])
    expect([...weekIndex(graph).compartments]).toEqual([['wall', [11]]])
  })

  test('en henvisning til en forelesning fra en støtteuke markerer trinnet der', () => {
    expect(supportWeeks(graph, reaction(graph, 'da'))).toEqual([12])
    expect(reactionLitWeeks(weekIndex(graph), 'da')).toEqual([12, 13])
  })

  test('en henvisning til en vanlig uke markerer ikke trinnet der', () => {
    // bc viser også til moduluke 14, som ikke er en støtteuke.
    expect(supportWeeks(graph, reaction(graph, 'bc'))).toEqual([])
    expect(reactionLitWeeks(weekIndex(graph), 'bc')).toEqual([13])
  })

  test('supportReactions lister trinnene en støtteuke markerer', () => {
    expect(supportReactions(graph, 11)).toEqual(['move-a'])
    expect(supportReactions(graph, 12)).toEqual(['da'])
    expect(supportReactions(graph, 13)).toEqual([])
  })
})

describe('ukene som kan velges', () => {
  test('ukene med innhold og ukene i module-weeks.yaml, stigende', () => {
    expect(weekIndex(graph).weeks).toEqual([11, 12, 13, 14, 15, 16])
  })

  test('uten module-weeks.yaml: bare ukene som har innhold', () => {
    const files = fixture()
    delete files['content/module-weeks.yaml']
    const plain = buildFromFiles(files)
    expect(plain.problems.map(formatProblem)).toEqual([])
    expect(weekIndex(plain.graph).weeks).toEqual([13, 14, 15])
    expect(supportWeeks(plain.graph, reaction(plain.graph, 'move-a'))).toEqual([])
  })
})

/* ---------- filteret ---------- */

describe('ukevalget: bare denne, og til og med', () => {
  test('uten valg treffer alt, også det som ikke har noen uke', () => {
    expect(weekMatches([], null)).toBe(true)
    expect(weekMatches([14], null)).toBe(true)
  })

  test('«bare denne» treffer uken selv', () => {
    expect(weekMatches([13], only(13))).toBe(true)
    expect(weekMatches([14, 15], only(15))).toBe(true)
    expect(weekMatches([13], only(14))).toBe(false)
    expect(weekMatches([], only(13))).toBe(false)
  })

  test('«til og med» treffer uken og alle tidligere', () => {
    expect(weekMatches([11], upTo(13))).toBe(true)
    expect(weekMatches([13], upTo(13))).toBe(true)
    expect(weekMatches([14, 15], upTo(14))).toBe(true)
    expect(weekMatches([14], upTo(13))).toBe(false)
    expect(weekMatches([], upTo(30))).toBe(false)
  })

  test('matchedWeek er den seneste uken som treffer', () => {
    expect(matchedWeek([11, 13], upTo(14))).toBe(13)
    expect(matchedWeek([14, 15], only(15))).toBe(15)
    expect(matchedWeek([14, 15], only(13))).toBeNull()
  })

  test('veier og reaksjoner mot filteret', () => {
    const index = weekIndex(graph)
    expect(pathwayInFilter(index, 'down', only(13))).toBe(true)
    expect(pathwayInFilter(index, 'onward', only(13))).toBe(false)
    expect(pathwayInFilter(index, 'onward', upTo(14))).toBe(true)
    expect(pathwayInFilter(index, 'overridden', only(15))).toBe(true)
    expect(pathwayInFilter(index, 'planned-unknown', upTo(30))).toBe(false)
    expect(pathwayInFilter(index, 'planned-unknown', null)).toBe(true)
    expect(reactionInFilter(index, 'move-a', only(11))).toBe(true)
    expect(reactionInFilter(index, 'move-a', only(14))).toBe(true)
    expect(reactionInFilter(index, 'move-a', only(13))).toBe(false)
    expect(reactionInFilter(index, 'loose', upTo(30))).toBe(false)
  })

  test('pathwaysInFilter: hoveduken først, så de som bare er «også» med', () => {
    const hits = pathwaysInFilter(graph, only(15))
    expect(hits.map((hit) => [hit.pathway.id, hit.secondary])).toEqual([
      ['planned-later', false],
      ['overridden', true],
    ])
    expect(pathwaysInFilter(graph, only(13)).map((hit) => hit.pathway.id)).toEqual([
      'down',
      'by-steps',
      'tied',
    ])
    expect(pathwaysInFilter(graph, only(16))).toEqual([])
  })
})

/* ---------- validering ---------- */

describe('validering av moduluker', () => {
  test('fiksturen er uten problemer', () => {
    expect(built.problems.map(formatProblem)).toEqual([])
  })

  const withSources = (sources: string) =>
    buildFromFiles(fixture({ 'content/sources/extra.yaml': sources })).problems

  test('moduleWeek må stemme med «moduluke N» i henvisningen', () => {
    const problems = withSources(`
- id: lec-wrong
  kind: lecture
  citation: Forelesning «Feil», moduluke 13.
  moduleWeek: 14
`)
    expect(summary(problems)).toEqual(['error source-module-week source:lec-wrong'])
    expect(problems[0].path).toBe('moduleWeek')
    expect(problems[0].message).toBe('moduleWeek er 14, men henvisningen sier «moduluke 13»')
    expect(problems[0].file).toBe('content/sources/extra.yaml')
  })

  test('en henvisning som nevner uken, krever feltet', () => {
    const problems = withSources(`
- id: lec-missing
  kind: lecture
  citation: Forelesning «Mangler», moduluke 15.
`)
    expect(summary(problems)).toEqual(['error source-module-week source:lec-missing'])
    expect(problems[0].message).toContain('Legg til moduleWeek: 15')
  })

  test('det korte navnet teller også', () => {
    const problems = withSources(`
- id: lec-short
  kind: lecture
  citation: Forelesning «Kort».
  short: Forelesning «Kort», moduluke 13
  moduleWeek: 12
`)
    expect(summary(problems)).toEqual(['error source-module-week source:lec-short'])
  })

  test('en henvisning som nevner to forskjellige uker, er en feil', () => {
    const problems = withSources(`
- id: lec-two
  kind: lecture
  citation: Forelesning «To», moduluke 14 og moduluke 15.
  moduleWeek: 14
`)
    expect(summary(problems)).toEqual(['error source-module-week source:lec-two'])
    expect(problems[0].message).toContain('flere moduluker (14 og 15)')
  })

  test('en forelesning uten moduluke gir en advarsel, ikke en feil', () => {
    const problems = withSources(`
- id: lec-unplaced
  kind: lecture
  citation: Forelesning «Uten uke».
`)
    expect(summary(warningsOf(problems))).toEqual([
      'warning source-no-module-week source:lec-unplaced',
    ])
    expect(errorsOf(problems)).toEqual([])
  })

  test('en lærebok trenger ingen moduluke, men kan ha en som stemmer', () => {
    expect(
      withSources(`
- { id: book-plain, kind: textbook, citation: En lærebok }
- { id: sheet-week, kind: guideline, citation: 'Oppgaveark, moduluke 14', moduleWeek: 14 }
`),
    ).toEqual([])
  })

  test('et tall utenfor 10–30 blir stoppet av skjemaet', () => {
    const problems = withSources(`
- id: lec-calendar
  kind: lecture
  citation: Forelesning «Kalender».
  moduleWeek: 47
`)
    expect(summary(errorsOf(problems))).toEqual(['error schema source:lec-calendar'])
  })

  test('samme moduluke to ganger i module-weeks.yaml', () => {
    const problems = buildFromFiles(
      fixture({
        'content/module-weeks.yaml': `${WEEKS}
- week: 13
  title: En gang til
  role: core
`,
      }),
    ).problems
    expect(summary(problems)).toEqual(['error module-week-duplicate week:13'])
    expect(problems[0].message).toContain('moduluke 13 står to ganger')
  })

  test('marks må peke på et kompartment som finnes', () => {
    const problems = buildFromFiles(
      fixture({
        'content/module-weeks.yaml': `
- week: 11
  title: Vegger
  role: support
  marks: { compartments: [roof] }
`,
      }),
    ).problems
    expect(summary(problems)).toEqual(['error unknown-reference week:11'])
    expect(problems[0].path).toBe('marks.compartments[0]')
  })

  test('en ukjent nøkkel eller en liste uten week gir skjemafeil med filnavn', () => {
    const problems = buildFromFiles(
      fixture({ 'content/module-weeks.yaml': '- { week: 13, title: Tema, role: core, uke: 47 }' }),
    ).problems
    expect(summary(problems)).toEqual(['error schema week:13'])
    expect(problems[0].file).toBe('content/module-weeks.yaml')
  })
})

/* ---------- adressen ---------- */

describe('ukevalget i adressen', () => {
  test('?moduluke=13 er «bare denne», og modus=tom er «til og med»', () => {
    expect(parseWeekQuery('#/kart?moduluke=13')).toEqual({ week: 13, mode: 'only' })
    expect(parseWeekQuery('#/kart?moduluke=13&modus=tom')).toEqual({ week: 13, mode: 'upto' })
    expect(parseWeekQuery('#/ark/glycolysis?modus=tom&moduluke=14')).toEqual({
      week: 14,
      mode: 'upto',
    })
    expect(parseWeekQuery('#/r/pfk1?moduluke=12&modus=bare')).toEqual({ week: 12, mode: 'only' })
  })

  test('uten valg, eller med et ugyldig tall: alle uker', () => {
    for (const hash of [
      '',
      '#/kart',
      '#/kart?',
      '#/kart?modus=tom',
      '#/kart?moduluke=',
      '#/kart?moduluke=tretten',
      '#/kart?moduluke=9',
      '#/kart?moduluke=31',
      '#/kart?moduluke=47',
      '#/kart?moduluke=13.5',
      '#/kart?moduluke=-13',
      '#/kart?uke=13',
    ]) {
      expect(parseWeekQuery(hash), hash).toBeNull()
    }
  })

  test('en ukjent modus er «bare denne»', () => {
    expect(parseWeekQuery('#/kart?moduluke=13&modus=alt')).toEqual({ week: 13, mode: 'only' })
  })

  test('hasWeekQuery sier om adressen nevner valget i det hele tatt', () => {
    expect(hasWeekQuery('#/kart?moduluke=13')).toBe(true)
    expect(hasWeekQuery('#/kart?moduluke=99')).toBe(true)
    expect(hasWeekQuery('#/kart')).toBe(false)
    expect(hasWeekQuery('#/kart?modus=tom')).toBe(false)
  })

  test('formatWeekQuery skriver det korteste som gir samme valg', () => {
    expect(formatWeekQuery(null)).toBe('')
    expect(formatWeekQuery(only(13))).toBe('?moduluke=13')
    expect(formatWeekQuery(upTo(13))).toBe('?moduluke=13&modus=tom')
  })

  test('valget overlever en runde gjennom adressen, i alle visninger', () => {
    const routes = [
      formatRoute({ view: 'map', reaction: null }),
      formatRoute({ view: 'map', reaction: 'pfk1' }),
      formatRoute({ view: 'sheet', pathway: 'glycolysis' }),
      formatRoute({ view: 'kinetics', tab: 'begreper' }),
    ]
    for (const route of routes) {
      for (const filter of [null, only(11), only(30), upTo(14)]) {
        const hash = withWeekQuery(route, filter)
        expect(parseWeekQuery(hash), hash).toEqual(filter)
        // Ruten foran «?» leses som før.
        expect(formatRoute(parseHash(hash)), hash).toBe(route)
      }
    }
  })

  test('withWeekQuery bytter ut valget og lar resten av adressen stå', () => {
    expect(withWeekQuery('#/r/pfk1', only(13))).toBe('#/r/pfk1?moduluke=13')
    expect(withWeekQuery('#/r/pfk1?moduluke=13', upTo(14))).toBe('#/r/pfk1?moduluke=14&modus=tom')
    expect(withWeekQuery('#/r/pfk1?moduluke=13&modus=tom', null)).toBe('#/r/pfk1')
    expect(withWeekQuery('#/kart?annet=1&moduluke=13', only(15))).toBe('#/kart?moduluke=15&annet=1')
    expect(withWeekQuery('#/kart?annet=1&moduluke=13', null)).toBe('#/kart?annet=1')
    // En ugyldig rute står urørt: appen sier fra om den selv.
    expect(withWeekQuery('#/r/IKKE_EN_ID', only(13))).toBe('#/r/IKKE_EN_ID?moduluke=13')
    expect(withWeekQuery('', only(13))).toBe('#/kart?moduluke=13')
  })

  test('parseHash ser bort fra valget', () => {
    expect(parseHash('#/r/pfk1?moduluke=13&modus=tom')).toEqual({ view: 'map', reaction: 'pfk1' })
    expect(parseHash('#/ark/glycolysis?moduluke=14')).toEqual({
      view: 'sheet',
      pathway: 'glycolysis',
    })
    expect(parseHash('#/kinetikk/lekeplass?moduluke=12')).toEqual({
      view: 'kinetics',
      tab: 'lekeplass',
    })
  })
})

/* ---------- kartet: hva som tones ned ---------- */

describe('kartet under et ukevalg', () => {
  test('uten valg er ingenting tonet ned', () => {
    expect(weekMarks(graph, map, null)).toBeNull()
    expect(weekEdgeStates(map, null).size).toBe(0)
    expect(buildEdgeViews(graph, map).every((view) => !view.dimmed)).toBe(true)
  })

  test('uken veien er fra: alle trinn og stasjoner er fremhevet', () => {
    const marks = weekMarks(graph, map, only(13))
    expect([...(marks?.reactions ?? [])].sort()).toEqual(['ab', 'bc'])
    expect([...(marks?.nodes ?? [])].sort()).toEqual(['a', 'b', 'c'])
    expect([...(marks?.metabolites ?? [])].sort()).toEqual(['a', 'b', 'c'])
    expect(weekEdgeStates(map, marks).size).toBe(0)
  })

  test('en annen uke: trinnene bruker pilsystemets nedtonede form, og stasjonene tones ned', () => {
    const marks = weekMarks(graph, map, only(14))
    expect([...(marks?.reactions ?? [])]).toEqual([])
    expect([...(marks?.nodes ?? [])]).toEqual([])
    const states = weekEdgeStates(map, marks)
    expect([...states.keys()].sort()).toEqual(['ab', 'bc'])
    expect([...states.values()].every((state) => state.dimmed === true)).toBe(true)
    const views = buildEdgeViews(graph, map, states)
    expect(views.map((view) => [view.reaction.id, view.dimmed])).toEqual([
      ['ab', true],
      ['bc', true],
    ])
  })

  test('kryssreferansen til moduluke 14 på trinnet bc fremhever det ikke der', () => {
    expect(weekMarks(graph, map, only(14))?.reactions.has('bc')).toBe(false)
  })

  test('«til og med» fremhever alt fra tidligere uker', () => {
    const marks = weekMarks(graph, map, upTo(14))
    expect([...(marks?.reactions ?? [])].sort()).toEqual(['ab', 'bc'])
    expect(weekEdgeStates(map, marks).size).toBe(0)
  })

  test('veiene som er fremhevet, også de som bare har et reservert område', () => {
    const lit = (filter: WeekFilter) => [...(weekMarks(graph, map, filter)?.pathways ?? [])].sort()
    expect(lit(only(13))).toEqual(['by-steps', 'down', 'tied'])
    expect(lit(only(14))).toEqual(['onward', 'overridden'])
    expect(lit(only(15))).toEqual(['overridden', 'planned-later'])
    expect(lit(upTo(14))).toEqual(['by-steps', 'down', 'onward', 'overridden', 'tied'])
    expect(lit(only(16))).toEqual([])
  })

  test('en støtteuke markerer kompartmentet sitt', () => {
    expect([...(weekMarks(graph, map, only(11))?.compartments ?? [])]).toEqual(['wall'])
    expect([...(weekMarks(graph, map, upTo(13))?.compartments ?? [])]).toEqual(['wall'])
    expect([...(weekMarks(graph, map, only(13))?.compartments ?? [])]).toEqual([])
  })

  test('merket på et område sier alle ukene veien hører til', () => {
    const index = weekIndex(graph)
    expect(weekTag(index, 'down', only(13))).toEqual({ weeks: [13], secondary: false })
    expect(weekTag(index, 'overridden', only(14))).toEqual({ weeks: [14, 15], secondary: false })
    expect(weekTag(index, 'overridden', only(15))).toEqual({ weeks: [14, 15], secondary: true })
    expect(weekTag(index, 'down', only(14))).toBeNull()
    expect(weekTag(index, 'planned-unknown', upTo(30))).toBeNull()
    expect(weekTag(index, 'finnes-ikke', only(13))).toBeNull()
  })

  test('weeksLabel skriver alltid «moduluke»', () => {
    expect(weeksLabel([14])).toBe('moduluke 14')
    expect(weeksLabel([14, 15])).toBe('moduluke 14 og 15')
    expect(weeksLabel([11, 13, 14])).toBe('moduluke 11, 13 og 14')
    expect(weeksLabel([])).toBe('')
  })
})

describe('merket legges utenom navn og kort', () => {
  const frame = { x1: 0, x2: 300, top: 100, bottom: 200 }
  const size = { w: 60, h: 12 }

  test('midt på overkanten når det er fritt', () => {
    expect(placeTag(frame, size, 5, [])).toEqual({ x: 150, y: 100, edge: 'top', side: 'centre' })
  })

  test('til høyre, så til venstre, når midten er opptatt', () => {
    const middle = { x: 130, y: 95, w: 40, h: 10 }
    expect(placeTag(frame, size, 5, [middle])).toMatchObject({ x: 265, edge: 'top', side: 'right' })
    const right = { x: 230, y: 95, w: 80, h: 10 }
    expect(placeTag(frame, size, 5, [middle, right])).toMatchObject({
      x: 35,
      edge: 'top',
      side: 'left',
    })
  })

  test('på underkanten når hele overkanten er opptatt', () => {
    const above = { x: 0, y: 90, w: 300, h: 20 }
    expect(placeTag(frame, size, 5, [above])).toEqual({
      x: 150,
      y: 200,
      edge: 'bottom',
      side: 'centre',
    })
  })

  test('et merke som er bredere enn rammen, står midt på: oppe, ellers nede', () => {
    const narrow = { x1: 0, x2: 50, top: 100, bottom: 200 }
    const above = { x: 0, y: 90, w: 50, h: 20 }
    expect(placeTag(narrow, size, 5, [])).toMatchObject({ x: 25, edge: 'top', side: 'centre' })
    expect(placeTag(narrow, size, 5, [above])).toMatchObject({
      x: 25,
      edge: 'bottom',
      side: 'centre',
    })
  })

  test('midt på overkanten når ingen plass er fri', () => {
    const everything = { x: -200, y: 0, w: 700, h: 300 }
    expect(placeTag(frame, size, 5, [everything])).toEqual({
      x: 150,
      y: 100,
      edge: 'top',
      side: 'centre',
    })
  })
})

describe('merket på små områder som står tett', () => {
  const frame = { x1: 0, x2: 70, top: 100, bottom: 120 }
  const size = { w: 60, h: 12 }

  test('på høyre kant når over- og underkanten er opptatt, ellers på venstre', () => {
    const nameAbove = { x: 0, y: 90, w: 70, h: 12 }
    const nameBelow = { x: 0, y: 118, w: 70, h: 12 }
    // Merket står utenfor rammen, inntil kanten.
    expect(placeTag(frame, size, 5, [nameAbove, nameBelow])).toEqual({
      x: 100,
      y: 110,
      edge: 'right',
      side: 'centre',
    })
    const cardToTheRight = { x: 72, y: 80, w: 200, h: 60 }
    expect(placeTag(frame, size, 5, [nameAbove, nameBelow, cardToTheRight])).toEqual({
      x: -30,
      y: 110,
      edge: 'left',
      side: 'centre',
    })
  })

  test('aldri utenfor kartflaten: da velges plassen som dekker minst', () => {
    const nameAbove = { x: 0, y: 90, w: 70, h: 12 }
    const nameBelow = { x: 0, y: 124, w: 70, h: 12 }
    const cardToTheRight = { x: 72, y: 80, w: 200, h: 60 }
    // Venstre kant er fri, men ligger utenfor kartflaten (x < 0). Merket på underkanten
    // dekker to enheter av navnet under, merket på overkanten åtte av navnet over.
    const bounds = { x: 0, y: 0, w: 1000, h: 1000 }
    expect(placeTag(frame, size, 5, [nameAbove, nameBelow, cardToTheRight], bounds)).toEqual({
      x: 35,
      y: 120,
      edge: 'bottom',
      side: 'centre',
    })
  })

  test('et merke som alt er plassert, er et hinder for det neste', () => {
    const first = placeTag(frame, size, 5, [])
    const second = placeTag({ ...frame, top: 104, bottom: 124 }, size, 5, [tagBox(first, size)])
    expect(first.edge).toBe('top')
    expect(second.edge).toBe('bottom')
    expect(tagBox(first, size)).toEqual({ x: 5, y: 94, w: 60, h: 12 })
  })
})

describe('den frie delen av et område', () => {
  const box = { x: 0, y: 0, w: 100, h: 200 }
  const area = (part: { w: number; h: number }) => part.w * part.h

  test('hele området når ingenting dekker det', () => {
    expect(freePart(box, [], area)).toBe(box)
    expect(freePart(box, [{ x: 500, y: 500, w: 10, h: 10 }], area)).toBe(box)
  })

  test('delen over et kort som dekker nedre del', () => {
    const card = { x: -20, y: 120, w: 300, h: 60 }
    expect(freePart(box, [card], area)).toEqual({ x: 0, y: 0, w: 100, h: 120 })
  })

  test('hjørnet som er fritt når to kort dekker hver sin kant', () => {
    const right = { x: 60, y: -10, w: 100, h: 110 }
    const below = { x: -10, y: 100, w: 200, h: 80 }
    expect(freePart(box, [right, below], area)).toEqual({ x: 0, y: 0, w: 60, h: 100 })
  })

  test('null når alt er dekket', () => {
    expect(freePart(box, [{ x: -1, y: -1, w: 102, h: 202 }], area)).toBeNull()
  })
})

describe('navnet i et fremhevet område', () => {
  const zone = (box: { x: number; y: number; w: number; h: number }, name: string) => ({
    name,
    box,
    labelAt: { x: box.x + box.w / 2, y: box.y + box.h / 2 },
    rotated: false,
    emphasis: { lines: [name], fontSize: 10 },
  })
  const wide = { x: 0, y: 0, w: 600, h: 120 }

  test('får ønsket skrift når området har plass, og blir ikke bredere enn området', () => {
    const roomy = litZoneLabel(zone(wide, 'kort navn'), [], 30, 20, 130)
    expect(roomy?.fontSize).toBe(30)
    // Tjue tegn i 600 enheter: 600 / (20 · 0,58) ≈ 51,7. Ønsket skrift 90 får ikke plass.
    const tight = litZoneLabel(zone(wide, 'fruktosemetabolismen'), [], 90, 20, 130)
    expect(tight?.fontSize).toBeCloseTo(600 / (20 * 0.58), 5)
    expect(tight ? tight.box.w : 0).toBeLessThanOrEqual(600 + 1e-6)
    expect(tight ? [tight.x, tight.y] : []).toEqual([300, 60])
  })

  test('heller litt ut over kanten i minste lesbare skrift enn å forsvinne', () => {
    // Innenfor området blir skriften 51,7. Minste lesbare er 60: da får navnet stikke ut.
    const small = litZoneLabel(zone(wide, 'fruktosemetabolismen'), [], 90, 60, 130)
    expect(small?.fontSize).toBe(60)
    // Trengs det mer enn en firedel ut over kanten, blir skriften stående (og navnet skjules).
    const tooSmall = litZoneLabel(zone(wide, 'fruktosemetabolismen'), [], 90, 70, 130)
    expect(tooSmall?.fontSize).toBeCloseTo(600 / (20 * 0.58), 5)
  })

  test('står i den frie delen når et veikort dekker resten', () => {
    const tall = { x: 0, y: 0, w: 120, h: 900 }
    const card = { x: -100, y: 500, w: 600, h: 300 }
    const label = litZoneLabel(
      { ...zone(tall, 'glukoneogenesen'), rotated: true },
      [card],
      40,
      20,
      130,
    )
    expect(label?.rotated).toBe(true)
    expect(label ? [label.x, label.y] : []).toEqual([60, 250])
    // Navnet holder seg over kortet.
    expect(label ? label.box.y + label.box.h : 0).toBeLessThanOrEqual(500)
  })

  test('null når hele området ligger under et veikort', () => {
    const card = { x: -10, y: -10, w: 700, h: 200 }
    expect(litZoneLabel(zone(wide, 'kort navn'), [card], 30, 20, 130)).toBeNull()
  })
})

describe('oppsummeringen for en uke', () => {
  test('tegnet og ikke tegnet holdes fra hverandre', () => {
    const week13 = weekSummary(graph, map, only(13))
    expect(week13.entry?.title).toBe('Første uke')
    expect(week13.drawn.map((hit) => hit.pathway.id)).toEqual(['down'])
    expect(week13.undrawn.map((hit) => hit.pathway.id)).toEqual(['by-steps', 'tied'])
    expect(week13.hasArea).toBe(true)
  })

  test('veiene med et område på kartet står først blant dem som ikke er tegnet', () => {
    const week14 = weekSummary(graph, map, only(14))
    expect(week14.drawn).toEqual([])
    expect(week14.undrawn.map((hit) => [hit.pathway.id, hit.onMap])).toEqual([
      ['onward', true],
      ['overridden', false],
    ])
    expect(weekArea(week14)).toEqual({ drawn: [], zones: ['onward'], reactions: [] })
  })

  test('en vei som bare er «også» med, er merket slik', () => {
    const week15 = weekSummary(graph, map, only(15))
    expect(week15.undrawn.map((hit) => [hit.pathway.id, hit.secondary])).toEqual([
      ['planned-later', false],
      ['overridden', true],
    ])
  })

  test('en uke uten noe på kartet gir en tom oppsummering med notatet fra innholdet', () => {
    const week16 = weekSummary(graph, map, only(16))
    expect(week16.drawn).toEqual([])
    expect(week16.undrawn).toEqual([])
    expect(week16.steps).toEqual([])
    expect(week16.hasArea).toBe(false)
    expect(week16.entry?.note).toBe('Ingenting er lagt inn.')
  })

  test('en støtteuke: bare trinn som er tegnet på kartet, og kompartmentet', () => {
    // move-a er markert av moduluke 11, men er ikke trinn i en tegnet vei.
    const week11 = weekSummary(graph, map, only(11))
    expect(week11.steps).toEqual([])
    expect(week11.compartments.map((c) => c.id)).toEqual(['wall'])
    expect(week11.entry?.role).toBe('support')
  })

  test('«til og med» har ingen egen innføring og ingen liste over trinn', () => {
    const upTo14 = weekSummary(graph, map, upTo(14))
    expect(upTo14.entry).toBeNull()
    expect(upTo14.steps).toEqual([])
    expect(upTo14.drawn.map((hit) => hit.pathway.id)).toEqual(['down'])
    expect(upTo14.undrawn.map((hit) => hit.pathway.id)).toEqual([
      'onward',
      'by-steps',
      'tied',
      'overridden',
    ])
  })
})

/* ---------- det ekte innholdet ---------- */

describe('det ekte innholdet: moduluker', () => {
  const real = loadGraph()
  const index = weekIndex(real.graph)
  const weeksFor = (id: string) => {
    const found = index.pathways.get(id)
    if (!found) throw new Error(`veien «${id}» finnes ikke i content/`)
    return found
  }

  test('hver forelesning har moduleWeek, og tallet er det henvisningen sier', () => {
    const lectures = [...real.graph.sources.values()].filter((source) => source.kind === 'lecture')
    expect(lectures.length).toBeGreaterThan(10)
    for (const source of lectures) {
      expect(source.moduleWeek, source.id).toBeDefined()
      expect(citedModuleWeeks(source.citation), source.id).toEqual([source.moduleWeek])
    }
  })

  test('ukene som kan velges, er moduluke 11 til 16', () => {
    expect(index.weeks).toEqual([11, 12, 13, 14, 15, 16])
    for (const week of index.weeks) {
      expect(week).toBeGreaterThanOrEqual(MODULE_WEEK_MIN)
      expect(week).toBeLessThanOrEqual(MODULE_WEEK_MAX)
    }
  })

  test('moduluke 11 og 12 er støtteuker, og 13 til 16 har egne temaer', () => {
    const roles = [...real.graph.moduleWeeks.values()].map((entry) => [entry.week, entry.role])
    expect(roles).toEqual([
      [11, 'support'],
      [12, 'support'],
      [13, 'core'],
      [14, 'core'],
      [15, 'core'],
      [16, 'core'],
    ])
    expect(real.graph.moduleWeeks.get(12)?.link).toBe('kinetics')
  })

  test('veiene som er tegnet på kartet, er fra moduluke 13', () => {
    for (const id of [
      'glycolysis',
      'anaerobic-glycolysis',
      'pyruvate-oxidation',
      'tca-cycle',
      'anaplerosis',
    ]) {
      expect(weeksOf(weeksFor(id)), id).toEqual([13])
      expect(weeksFor(id).basis, id).toBe('sources')
    }
  })

  test('veiene fra moduluke 14 hører til 14, selv om de gjenbruker trinn fra moduluke 13', () => {
    for (const id of [
      'gluconeogenesis',
      'gluconeogenesis-from-lactate',
      'cori-cycle',
      'f26bp-regulation',
      'oxphos',
      'atp-synthesis',
      'malate-aspartate-shuttle',
      'glycogenesis',
      'glycogenolysis',
      'pentose-phosphate-pathway',
      'acetone-formation',
    ]) {
      expect(weeksOf(weeksFor(id)), id).toEqual([14])
    }
    // Sju av trinnene i glukoneogenesen er glykolysens: de står som kryssreferanse.
    expect(weeksFor('gluconeogenesis').cited).toContain(13)
  })

  test('fettsyrenedbrytningen og ketonlegemene: moduluke 14, og også 15, med forbehold', () => {
    for (const id of [
      'fatty-acid-activation',
      'carnitine-shuttle',
      'beta-oxidation',
      'ketogenesis',
      'ketone-body-utilization',
    ]) {
      const weeks = weeksFor(id)
      expect([weeks.primary, weeks.also, weeks.basis], id).toEqual([14, [15], 'override'])
      expect(weeks.note, id).toContain('LSB-arkene')
      expect(weeks.note, id).toContain('bekreftes mot timeplanen')
    }
  })

  test('trinnene i β-oksidasjonen følger veien inn i moduluke 15', () => {
    for (const step of pathway(real.graph, 'beta-oxidation').steps) {
      expect(reactionLitWeeks(index, step.reaction), step.reaction).toEqual([14, 15])
    }
  })

  test('veiene fra moduluke 15 er skrevet, og uken regnes ut fra forelesningene', () => {
    for (const id of [
      'amino-acid-metabolism',
      'direct-deamination',
      'glutamine-nitrogen-transport',
      'glucose-alanine-cycle',
      'urea-cycle',
      'aspartate-argininosuccinate-shunt',
      'urea-synthesis-from-glutamate',
      'lipid-synthesis',
      'lipid-synthesis-from-glycerol',
      'lipolysis',
      'glycerophospholipid-synthesis',
      'cholesterol-synthesis',
      'dietary-cholesterol-uptake',
      'cholesterol-esterification',
      'bile-acid-synthesis',
    ]) {
      const weeks = weeksFor(id)
      expect([weeks.primary, weeks.also, weeks.basis], id).toEqual([15, [], 'sources'])
      expect(weeks.sources[0].moduleWeek, id).toBe(15)
      expect(pathway(real.graph, id).status, id).toBe('drafted')
      // Overstyringen fra da veien var planlagt, er fjernet: utregningen gir samme svar.
      expect(pathway(real.graph, id).moduleWeeks, id).toBeUndefined()
    }
    for (const id of [
      'lecture-amino-acid-metabolism',
      'lecture-lipid-metabolism',
      'lecture-cholesterol-metabolism',
    ]) {
      expect(real.graph.sources.get(id)?.moduleWeek, id).toBe(15)
    }
  })

  test('fettsyresyntesen er et læreboktillegg og står i moduluke 15 med overstyring', () => {
    const synthesis = pathway(real.graph, 'fatty-acid-synthesis')
    const weeks = weeksFor('fatty-acid-synthesis')
    expect([weeks.primary, weeks.also, weeks.cited, weeks.basis]).toEqual([
      15,
      [],
      [13, 14],
      'override',
    ])
    expect(weeks.note).toContain('LSB-arket for moduluke 15')
    expect(weeks.note).toContain('læreboktillegg')
    expect(weeks.note).toContain('bekreftes mot timeplanen')
    // Uten overstyringen ville kildene gitt moduluke 14: første forelesning veien viser
    // til, er den om β-oksidasjon og ketogenese.
    const derived = pathwayWeeks(real.graph, { ...synthesis, moduleWeeks: undefined })
    expect([derived.primary, derived.basis]).toEqual([14, 'sources'])
    // Trinnene følger veien inn i moduluke 15.
    expect(synthesis.steps.length).toBeGreaterThan(3)
    for (const step of synthesis.steps) {
      expect(reactionLitWeeks(index, step.reaction), step.reaction).toContain(15)
    }
  })

  test('planlagte veier har bare en uke der blokkplanen eller forelesningene sier det', () => {
    // Fasit for veiene som er planlagt i dag. En vei som blir skrevet (drafted) og får
    // forelesninger som kilder, faller ut av kontrollen her: da regnes uken ut. En ny
    // planlagt vei må føres opp, med eller uten uke, så ingen uke kommer til uten at
    // noen har tatt stilling til den.
    // lipid-synthesis, amino-acid-metabolism, urea-cycle og fatty-acid-synthesis er skrevet
    // (moduluke 15) og kontrolleres i testen «veiene fra moduluke 15» under.
    const expected: Record<string, number[]> = {
      '2-3-bpg-shunt': [],
      'fructose-metabolism': [13],
      'galactose-metabolism': [13],
      'membrane-transport': [11, 13],
      'heme-synthesis': [],
    }
    const planned = [...real.graph.pathways.values()].filter((p) => p.status === 'planned')
    expect(planned.map((p) => p.id).sort()).toEqual(Object.keys(expected).sort())
    for (const p of planned) {
      expect(Object.keys(expected), `ny planlagt vei: ${p.id}`).toContain(p.id)
      expect(weeksOf(weeksFor(p.id)), p.id).toEqual(expected[p.id])
      // En planlagt vei har ingen trinn: uken er alltid satt for hånd, med et notat.
      if (expected[p.id].length > 0) {
        expect(p.moduleWeeks?.note.length, p.id).toBeGreaterThan(40)
      }
    }
  })

  test('hver overstyring sier hva den bygger på', () => {
    const overridden = [...real.graph.pathways.values()].filter((p) => p.moduleWeeks)
    // Fasit: fire planlagte veier uten trinn, fettsyrenedbrytningen og ketonlegemene (også
    // moduluke 15), og fettsyresyntesen (læreboktillegg uten egen forelesning). De tre
    // veiene fra moduluke 15 som har fått forelesninger som kilder, har ikke lenger
    // overstyring: uken regnes ut.
    expect(overridden.map((p) => p.id).sort()).toEqual([
      'beta-oxidation',
      'carnitine-shuttle',
      'fatty-acid-activation',
      'fatty-acid-synthesis',
      'fructose-metabolism',
      'galactose-metabolism',
      'ketogenesis',
      'ketone-body-utilization',
      'membrane-transport',
    ])
    for (const p of overridden) {
      expect(p.moduleWeeks?.note, p.id).toMatch(/Bygger på|Forelesningen/)
    }
  })

  test('hver reaksjon har en moduluke fra kildene', () => {
    for (const reaction of real.graph.reactions.values()) {
      const weeks = index.reactions.get(reaction.id)
      expect(weeks?.primary, reaction.id).not.toBeNull()
    }
  })

  test('et trinn som senere forelesninger viser til, blir stående i uken det ble forelest', () => {
    // Heksokinase og malatdehydrogenase er sitert av forelesninger fra moduluke 14.
    for (const id of ['hexokinase', 'malate-dehydrogenase', 'pyruvate-carboxylase']) {
      const weeks = index.reactions.get(id)
      expect([weeks?.primary, weeks?.also, weeks?.cited], id).toEqual([13, [], [14]])
      expect(reactionLitWeeks(index, id), id).toEqual([13])
    }
    // Og omvendt: trinn fra moduluke 14 som viser tilbake til moduluke 13.
    for (const id of ['cpt1', 'pep-carboxykinase', 'complex-ii']) {
      expect(index.reactions.get(id)?.primary, id).toBe(14)
    }
  })

  test('moduluke 12 markerer PFK-1, som viser til forelesningen om enzymregulering', () => {
    expect(supportReactions(real.graph, 12)).toEqual(['pfk1'])
    expect(index.reactions.get('pfk1')?.primary).toBe(13)
    expect(reactionLitWeeks(index, 'pfk1')).toEqual([12, 13])
  })

  test('moduluke 11 markerer plasmamembranen og trinnene som frakter noe over en membran', () => {
    expect([...index.compartments]).toEqual([['plasma-membrane', [11]]])
    const marked = supportReactions(real.graph, 11)
    expect(marked).toContain('pyruvate-carrier')
    expect(marked).toContain('carnitine-acylcarnitine-translocase')
    expect(marked).toContain('adp-atp-translocase')
    for (const id of marked) {
      const r = reaction(real.graph, id)
      const enzyme = r.enzyme ? real.graph.enzymes.get(r.enzyme) : undefined
      expect(r.flags.includes('transport') || enzyme?.kind === 'transporter', id).toBe(true)
      // Trinnet er forelest sammen med veien sin, ikke i moduluke 11.
      expect(index.reactions.get(id)?.primary, id).not.toBe(11)
    }
  })

  test('på kartet: moduluke 13 og 14 fremhever hver sin del av det som er tegnet', () => {
    const realMap = computeLayout(real.graph)
    const drawn = realMap.edges.map((edge) => edge.reaction)
    const inWeek = (week: number) =>
      new Set(drawn.filter((id) => index.reactions.get(id)?.primary === week))
    // Alt som er tegnet, er forelest i moduluke 13 (glykolysen, PDH, sitronsyresyklusen)
    // eller 14 (oksidativ fosforylering, skytlene, og glukoneogenesens egne trinn: de tre
    // omgåelsene, inngangene for alanin og glyserol, og PFK-2/FBPase-2).
    expect(inWeek(13).size + inWeek(14).size).toBe(drawn.length)
    expect(inWeek(13).size).toBe(22)
    // 26 fra glukoneogenesen, oksidativ fosforylering og skytlene, 7 fra
    // glykogenmetabolismen (pyrofosfatase henger på buen og er ikke en egen kant), 14 fra
    // nedbrytningen av fettsyrer og ketonlegemene: aktiveringen (1), karnitinskyttelen (3),
    // β-oksidasjonen (5, med siste runde), ketogenesen (4) og acetonet (1), og 8 fra
    // pentosefosfatveien (3 i den oksidative fasen og 5 i den ikke-oksidative).
    expect(inWeek(14).size).toBe(55)
    for (const id of ['fbpase1', 'glucose-6-phosphatase', 'pep-carboxykinase', 'pfk2']) {
      expect(inWeek(14).has(id), id).toBe(true)
    }
    // Moduluke 13: ingen av veiene der bruker et trinn fra en annen uke.
    const week13 = weekMarks(real.graph, realMap, only(13))
    expect(week13?.reactions).toEqual(inWeek(13))
    expect([...(week13?.borrowed ?? [])]).toEqual([])
    expect(weekEdgeStates(realMap, week13).size).toBe(inWeek(14).size)
    // Moduluke 14: ukens egne trinn, og trinnene fra moduluke 13 som de TEGNEDE veiene i
    // uken bruker. Glukoneogenesen kjører glykolysens reversible trinn baklengs, og da
    // tegnes de fremhevet med det store pilhodet oppover. De tre irreversible trinnene i
    // glykolysen (heksokinase, PFK-1, pyruvatkinase) står nedtonet: dem går veien utenom.
    const week14 = weekMarks(real.graph, realMap, only(14))
    expect(week14?.reactions.has('complex-i')).toBe(true)
    expect(week14?.reactions.has('atp-synthase')).toBe(true)
    expect(Object.fromEntries(week14?.borrowed ?? [])).toEqual({
      'phosphoglucose-isomerase': 'reverse',
      aldolase: 'reverse',
      // Glukoneogenesen fra pyruvat går fra glyseraldehyd-3-fosfat til
      // dihydroksyacetonfosfat, glukoneogenesen fra glyserol den andre veien.
      'triose-phosphate-isomerase': 'none',
      gapdh: 'reverse',
      'phosphoglycerate-kinase': 'reverse',
      'phosphoglycerate-mutase': 'reverse',
      enolase: 'reverse',
      // Laktat → pyruvat i glukoneogenesen fra laktat.
      'lactate-dehydrogenase': 'reverse',
      // Trinn 8 på ringen: malat → oksaloacetat i malat-aspartat-skyttelen, og motsatt
      // vei i glukoneogenesen.
      'malate-dehydrogenase': 'none',
      'pyruvate-carboxylase': 'forward',
    })
    expect(week14?.reactions).toEqual(new Set([...inWeek(14), ...(week14?.borrowed.keys() ?? [])]))
    for (const id of ['hexokinase', 'pfk1', 'pyruvate-kinase']) {
      expect(week14?.reactions.has(id), id).toBe(false)
    }
    // Tilstandene pilene tegnes i: de nedtonede, og de lånte som går en annen vei enn
    // pilen er tegnet (pyruvatkarboksylase går som tegnet og trenger ingen).
    const states14 = weekEdgeStates(realMap, week14)
    const dimmed14 = [...states14].filter(([, state]) => state.dimmed).map(([id]) => id)
    expect(dimmed14).toHaveLength(inWeek(13).size - 10)
    expect(states14.get('enolase')).toEqual({ flow: 'reverse' })
    expect(states14.get('malate-dehydrogenase')).toEqual({ flow: 'none' })
    expect(states14.has('pyruvate-carboxylase')).toBe(false)
    expect(states14.get('hexokinase')).toEqual({ dimmed: true })
    expect(states14.size).toBe(dimmed14.length + 9)
    // Støtteukene. Moduluke 12: ett trinn. Moduluke 11: alt som frakter noe over en
    // membran, som nå er pyruvatbæreren, translokasene, skyttelens transportører,
    // frikoplingen, transporten av malat og fosfoenolpyruvat ut av matriks i
    // glukoneogenesen, og translokasen i karnitinskyttelen.
    expect([...(weekMarks(real.graph, realMap, only(12))?.reactions ?? [])]).toEqual(['pfk1'])
    expect([...(weekMarks(real.graph, realMap, only(11))?.reactions ?? [])].sort()).toEqual([
      'adp-atp-translocase',
      'carnitine-acylcarnitine-translocase',
      'dnp-uncoupling',
      'glutamate-aspartate-antiporter',
      'malate-alpha-ketoglutarate-antiporter',
      'malate-export',
      'pep-export',
      'phosphate-translocase',
      'pyruvate-carrier',
      'ucp1',
    ])
  })

  test('oppsummeringene: det som er tegnet, det som ikke er det, og ukene uten innhold', () => {
    const realMap = computeLayout(real.graph)
    const week13 = weekSummary(real.graph, realMap, only(13))
    expect(week13.drawn.map((hit) => hit.pathway.id)).toEqual([
      'glycolysis',
      'anaerobic-glycolysis',
      'pyruvate-oxidation',
      'tca-cycle',
      'anaplerosis',
    ])
    expect(week13.undrawn.map((hit) => [hit.pathway.id, hit.secondary])).toEqual([
      ['fructose-metabolism', false],
      ['galactose-metabolism', false],
      ['membrane-transport', true],
    ])
    const week14 = weekSummary(real.graph, realMap, only(14))
    // Glukoneogenesen med variantene sine og reguleringen av fruktose-2,6-bisfosfat er
    // tegnet, oksidativ fosforylering med delene sine og de to skytlene, og
    // pentosefosfatveien med de to fasene.
    expect(week14.drawn.map((hit) => hit.pathway.id)).toEqual([
      'fatty-acid-activation',
      'carnitine-shuttle',
      'beta-oxidation',
      'ketogenesis',
      'acetone-formation',
      'gluconeogenesis',
      'gluconeogenesis-from-lactate',
      'gluconeogenesis-from-alanine',
      'gluconeogenesis-from-glycerol',
      'f26bp-regulation',
      'glycogenesis',
      'glycogenolysis',
      'glycogenolysis-liver',
      'glycogen-debranching',
      'oxphos',
      'oxphos-succinate',
      'atp-synthesis',
      'glycerol-3-phosphate-shuttle',
      'malate-aspartate-shuttle',
      'uncoupling',
      'pentose-phosphate-oxidative-phase',
      'pentose-phosphate-non-oxidative-phase',
      'pentose-phosphate-pathway',
    ])
    // Alt i moduluke 14 som har et område på kartet, er tegnet.
    expect(week14.undrawn.filter((hit) => hit.onMap).map((hit) => hit.pathway.id)).toEqual([])
    // Cori-syklusen er skrevet, men tegnes ikke i cellen: den går mellom to organer, og
    // står som stubber ved laktat («fra muskel») og ved glukosen i ER-lumen.
    expect(week14.undrawn.find((hit) => hit.pathway.id === 'cori-cycle')?.onMap).toBe(false)
    const week15 = weekSummary(real.graph, realMap, only(15))
    // Veiene fra moduluke 15 er skrevet, men ingen av dem er tegnet. Fire av de seksten har
    // et reservert område på kartet. Det som er tegnet i uken, er nedbrytningen av fettsyrer
    // og ketogenesen, som hører til moduluke 14 og er stikkord igjen i 15 (also).
    expect(week15.drawn.map((hit) => [hit.pathway.id, hit.secondary])).toEqual([
      ['fatty-acid-activation', true],
      ['carnitine-shuttle', true],
      ['beta-oxidation', true],
      ['ketogenesis', true],
    ])
    expect(week15.undrawn.filter((hit) => !hit.secondary).map((hit) => hit.pathway.id)).toEqual(
      expect.arrayContaining([
        'lipid-synthesis',
        'amino-acid-metabolism',
        'urea-cycle',
        'fatty-acid-synthesis',
        'lipolysis',
        'cholesterol-synthesis',
      ]),
    )
    expect(week15.undrawn.filter((hit) => !hit.secondary)).toHaveLength(16)
    expect(
      week15.undrawn.filter((hit) => !hit.secondary && hit.onMap).map((hit) => hit.pathway.id),
    ).toEqual(['amino-acid-metabolism', 'urea-cycle', 'lipid-synthesis', 'fatty-acid-synthesis'])
    // Bruken av ketonlegemer skjer i andre vev og tegnes ikke i levercellen: den er bare
    // stubben fra β-hydroksybutyrat.
    expect(
      week15.undrawn.filter((hit) => hit.secondary).map((hit) => [hit.pathway.id, hit.onMap]),
    ).toEqual([['ketone-body-utilization', false]])
    const week12 = weekSummary(real.graph, realMap, only(12))
    expect(week12.steps.map((step) => step.reaction.id)).toEqual(['pfk1'])
    expect([week12.drawn.length, week12.undrawn.length]).toEqual([0, 0])
    const week11 = weekSummary(real.graph, realMap, only(11))
    expect(week11.steps.map((step) => step.reaction.id)).toEqual([
      'carnitine-acylcarnitine-translocase',
      'malate-export',
      'pep-export',
      'adp-atp-translocase',
      'phosphate-translocase',
      'malate-alpha-ketoglutarate-antiporter',
      'glutamate-aspartate-antiporter',
      'ucp1',
      'dnp-uncoupling',
      'pyruvate-carrier',
    ])
    expect(week11.undrawn.map((hit) => hit.pathway.id)).toEqual(['membrane-transport'])
    expect(week11.compartments.map((c) => c.id)).toEqual(['plasma-membrane'])
    // Moduluke 16 har ingenting på kartet, og innholdet sier det rett ut.
    const week16 = weekSummary(real.graph, realMap, only(16))
    expect(week16.hasArea).toBe(false)
    expect(week16.entry?.note).toContain('ingenting er markert')
  })

  test('«vis området»: en vei som ikke er tegnet, står bare med området sitt', () => {
    const realMap = computeLayout(real.graph)
    // Det tegnede i moduluke 14 er glukoneogenesen (som nå er tegnet, og bruker trinn fra
    // glykolysen baklengs), glykogenmetabolismen, oksidativ fosforylering, skytlene og
    // pentosefosfatveien. Ingen vei i uken står bare med området sitt lenger.
    const week14 = weekArea(weekSummary(real.graph, realMap, only(14)))
    expect(week14.drawn).toEqual(
      expect.arrayContaining([
        'gluconeogenesis',
        'f26bp-regulation',
        'oxphos',
        'atp-synthesis',
        'malate-aspartate-shuttle',
        'glycogenesis',
        'glycogenolysis',
        'pentose-phosphate-pathway',
      ]),
    )
    expect(week14.reactions).toEqual([])
    expect(week14.zones).toEqual([])
    // I moduluke 15 er ureasyklusen skrevet, men ikke tegnet: den står med området sitt.
    const week15 = weekArea(weekSummary(real.graph, realMap, only(15)))
    expect(week15.zones).toEqual(expect.arrayContaining(['urea-cycle']))
    expect(week15.zones).not.toContain('beta-oxidation')
    expect(week15.drawn).not.toContain('urea-cycle')
    const week13 = weekArea(weekSummary(real.graph, realMap, only(13)))
    expect(week13.drawn).toEqual(expect.arrayContaining(['glycolysis', 'tca-cycle']))
    expect(week13.zones).toEqual(expect.arrayContaining(['membrane-transport']))
    expect(week13.drawn).not.toContain('membrane-transport')
  })

  test('ingen tekst om moduluker nevner kalenderuker', () => {
    const texts = [
      ...[...real.graph.moduleWeeks.values()].flatMap((entry) => [
        entry.title,
        entry.note ?? '',
        entry.review.note ?? '',
      ]),
      ...[...real.graph.pathways.values()].map((p) => p.moduleWeeks?.note ?? ''),
    ]
    for (const text of texts) expect(text).not.toMatch(/kalenderuke/i)
  })
})

describe('fremhevingen av veiene i nivået «celle» (routeEmphasis)', () => {
  const { graph } = loadGraph()
  const index = weekIndex(graph)

  for (const week of [13, 14, 15]) {
    for (const mode of ['only', 'upto'] as const) {
      test(`moduluke ${week}, ${mode === 'only' ? 'bare denne uken' : 'til og med'}: samme veier som pathwaysInFilter`, () => {
        const filter: WeekFilter = { week, mode }
        const emphasis = routeEmphasis(index, filter)
        const on = [...emphasis]
          .filter(([, e]) => e.on)
          .map(([id]) => id)
          .sort()
        const expected = pathwaysInFilter(graph, filter)
          .map((hit) => hit.pathway.id)
          .sort()
        expect(on).toEqual(expected)
        expect(on.length).toBeGreaterThan(0)
        for (const [id, e] of emphasis) {
          if (mode === 'only' || !e.on) expect(e.flagWeek, id).toBeNull()
          else if (e.flagWeek !== null) {
            // Flagget står bare på veier fra en tidligere uke, med uken som traff filteret.
            expect(e.flagWeek, id).toBeLessThan(week)
            expect(e.flagWeek, id).toBe(matchedWeek(weeksOf(index.pathways.get(id)!), filter))
          }
        }
      })
    }
  }

  test('til og med uke 14: veiene fra uke 13 får flagget «uke 13», ukens egne veier ingen flagg', () => {
    const emphasis = routeEmphasis(index, { week: 14, mode: 'upto' })
    expect(emphasis.get('glycolysis')).toEqual({ on: true, flagWeek: 13 })
    expect(emphasis.get('gluconeogenesis')).toEqual({ on: true, flagWeek: null })
  })

  test('uten filter er alle veiene på, uten flagg', () => {
    const emphasis = routeEmphasis(index, null)
    expect(emphasis.size).toBe(graph.pathways.size)
    for (const e of emphasis.values()) expect(e).toEqual({ on: true, flagWeek: null })
  })
})
