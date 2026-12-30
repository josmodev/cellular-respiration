// Enhetstester for skjema, laster, regler, spørringer og energiregnskap.
// Fikstur: en oppdiktet vei a → b → c med et oppdiktet «ladet/brukt»-par.
// Ingen ekte biokjemi her; fasittester for ekte innhold ligger i egne testfiler.
import { describe, expect, test } from 'vitest'
import {
  addLedgers,
  compareNet,
  ledgerEntries,
  pathwayLedger,
  reactionLedger,
  runningLedger,
  scaleLedger,
} from '../src/derive/energy'
import { computeLayout } from '../src/derive/layout'
import {
  activePathways,
  consumersOf,
  emptyGraph,
  findEntity,
  parseNodeKey,
  pathwayMetabolites,
  pathwaysOfReaction,
  pathwaySteps,
  placedNodeKeys,
  producersOf,
  productsOf,
  reactionById,
  reactionsOfEnzyme,
  reactionsOfMetabolite,
  regulatedBy,
  reviewCounts,
  substratesOf,
} from '../src/model/graph'
import {
  buildFromFiles,
  classifyFile,
  loadGraph,
  parseContent,
  type RawFiles,
  structureAtomIndex,
  structureOriginIndex,
  structureTagIndex,
} from '../src/model/load'
import { allNames, fullName, shortName } from '../src/model/names'
import { errorsOf, formatProblem, type Problem, warningsOf } from '../src/model/problem'
import {
  Enzyme,
  Id,
  Name,
  Participant,
  PathwayLayout,
  Reaction,
  Regulation,
  Review,
  Step,
  WorldLayout,
} from '../src/model/schema'
import {
  checkCofactorStructures,
  checkLayoutStructureAtoms,
  checkStructureAlign,
  checkStructureChanges,
  type StructureAtomIndex,
  type StructureOriginIndex,
  type StructureTagIndex,
  validateGraph,
} from '../src/model/validate'
import { formatRoute, parseHash } from '../src/store/route'

/* ---------- fikstur ---------- */

const SOURCES = `
- { id: test-book, kind: textbook, citation: Oppdiktet testbok }
`

const COMPARTMENTS = `
- id: room
  name: { nb: rom, en: room }
  kind: space
- id: wall
  name: { nb: vegg, en: wall }
  kind: membrane
  separates: [room, room]
`

const METABOLITES = `
- { id: a, name: { nb: a, en: a }, kind: main, carbons: 2 }
- { id: b, name: { nb: b, en: b }, kind: main, carbons: 2 }
- { id: c, name: { nb: c, en: c }, kind: main, carbons: 2 }
- { id: d, name: { nb: d, en: d }, kind: main, carbons: 2 }
- { id: charged, name: { nb: ladet, en: charged }, kind: currency, pairedWith: spent }
- { id: spent, name: { nb: brukt, en: spent }, kind: currency, pairedWith: charged }
- { id: knob, name: { nb: bryter, en: knob }, kind: regulator-only }
`

const ENZYMES = `
- id: ab-enzyme
  name: { nb: ab-ase, en: ab-ase, abbr: ABase }
  kind: enzyme
  isozymes:
    - id: ab-slow
      name: { nb: treg ab-ase, en: slow ab-ase }
      tissues: [liver]
      properties: Oppdiktet isoform.
  review: { status: draft }
- id: bc-enzyme
  name: { nb: bc-ase, en: bc-ase }
  kind: enzyme
  review: { status: draft }
`

const REACTIONS = `
- id: ab
  name: { nb: a til b, en: a to b }
  enzyme: ab-enzyme
  compartment: room
  participants:
    - { m: a, side: in, role: main }
    - { m: charged, side: in, role: co }
    - { m: b, side: out, role: main }
    - { m: spent, side: out, role: co }
  reversible: false
  flags: [rate-limiting]
  core:
    oneLiner: Første trinn.
  regulation:
    - { by: knob, effect: inhibits, mechanism: allosteric, isozyme: ab-slow, note: Oppdiktet. }
  review: { status: draft }

- id: bc
  name: { nb: b til c, en: b to c }
  enzyme: bc-enzyme
  compartment: room
  participants:
    - { m: b, side: in, role: main }
    - { m: c, side: out, role: main }
  reversible: true
  core:
    oneLiner: Andre trinn.
  review: { status: draft }
`

const PATHWAYS = `
- id: down
  name: { nb: nedover, en: downward }
  status: active
  compartments: [room]
  per: a
  steps:
    - { reaction: ab }
    - { reaction: bc }
  net: { a: -1, c: 1, charged: -1, spent: 1 }
  review: { status: draft }
- id: elsewhere
  name: { nb: et annet sted, en: elsewhere }
  status: planned
  review: { status: draft }
`

const LAYOUT_DOWN = `
pathway: down
origin: [100, 100]
template: { kind: linear, spacing: 160 }
chain: [a, b, c]
nodes:
  b: { label: W }
edges:
  ab: { side: left }
ports:
  - { from: c, toPathway: elsewhere, at: [200, 320], label: til et annet sted }
`

const WORLD = `
size: [1000, 800]
compartments:
  room: { rect: [0, 0, 1000, 800] }
zones:
  - { pathway: down, rect: [0, 0, 400, 800] }
`

function fixture(overrides: RawFiles = {}): RawFiles {
  return {
    'content/sources.yaml': SOURCES,
    'content/compartments.yaml': COMPARTMENTS,
    'content/metabolites.yaml': METABOLITES,
    'content/enzymes/test.yaml': ENZYMES,
    'content/reactions/test.yaml': REACTIONS,
    'content/pathways.yaml': PATHWAYS,
    'layout/world.yaml': WORLD,
    'layout/down.yaml': LAYOUT_DOWN,
    ...overrides,
  }
}

function codes(problems: readonly Problem[]): string[] {
  return problems.map((p) => p.code)
}

const base = buildFromFiles(fixture())

/* ---------- skjema ---------- */

describe('skjema (små hull)', () => {
  test('checkedOn må være en dato som finnes', () => {
    const review = (checkedOn: string) =>
      Review.safeParse({ status: 'checked', sources: [{ source: 'test-book' }], checkedOn })
    expect(review('2026-11-20').success).toBe(true)
    expect(review('2028-02-29').success).toBe(true)
    for (const bad of ['2026-99-99', '2026-02-30', '2026-13-01', '2026-00-10', '20.11.2026']) {
      expect(review(bad).success, bad).toBe(false)
    }
  })

  test('isoform-id-er må være unike innenfor enzymet', () => {
    const isozyme = (id: string) => ({
      id,
      name: { nb: id, en: id },
      tissues: ['liver'],
      properties: 'Oppdiktet.',
    })
    const enzyme = (ids: string[]) =>
      Enzyme.safeParse({
        id: 'e',
        name: { nb: 'e', en: 'e' },
        kind: 'enzyme',
        isozymes: ids.map(isozyme),
        review: { status: 'draft' },
      })
    expect(enzyme(['slow', 'fast']).success).toBe(true)
    const duplicate = enzyme(['slow', 'slow'])
    expect(duplicate.success).toBe(false)
    expect(duplicate.error?.issues[0]?.path).toEqual(['isozymes', 1, 'id'])
  })

  test('indirect er en gyldig mekanisme, og ukjente mekanismer avvises', () => {
    const regulation = (mechanism: string) =>
      Regulation.safeParse({ by: 'knob', effect: 'activates', mechanism, note: 'Oppdiktet.' })
    expect(regulation('indirect').success).toBe(true)
    expect(regulation('hormonal').success).toBe(false)
  })
})

describe('skjema', () => {
  test('id må være kebab-case ASCII', () => {
    for (const ok of ['a', 'pfk1', 'fructose-6-phosphate', '1-3-bisphosphoglycerate']) {
      expect(Id.safeParse(ok).success, ok).toBe(true)
    }
    for (const bad of ['', 'PFK1', 'pfk_1', 'glukose-6-fosfat-å', 'a--b', '-a', 'a-', 'a b', 12]) {
      expect(Id.safeParse(bad).success, String(bad)).toBe(false)
    }
  })

  test('navn krever nb og en, og fyller inn tom aliasliste', () => {
    expect(Name.parse({ nb: 'rom', en: 'room' })).toEqual({ nb: 'rom', en: 'room', aliases: [] })
    expect(Name.safeParse({ nb: 'rom' }).success).toBe(false)
  })

  test("review: 'checked' krever kilde og dato, 'draft' krever ingenting", () => {
    expect(Review.parse({ status: 'draft' })).toEqual({ status: 'draft', sources: [] })
    expect(Review.safeParse({ status: 'checked' }).success).toBe(false)
    expect(
      Review.safeParse({ status: 'checked', sources: [{ source: 'test-book' }] }).success,
    ).toBe(false)
    expect(Review.safeParse({ status: 'checked', checkedOn: '2026-11-18' }).success).toBe(false)
    expect(
      Review.safeParse({
        status: 'checked',
        sources: [{ source: 'test-book', loc: 'kap. 1' }],
        checkedOn: '2026-11-18',
      }).success,
    ).toBe(true)
    expect(
      Review.safeParse({
        status: 'checked',
        sources: [{ source: 'test-book' }],
        checkedOn: '18.11.2026',
      }).success,
    ).toBe(false)
  })

  test('standardverdier: n = 1, dir = forward, times = 1', () => {
    expect(Participant.parse({ m: 'a', side: 'in', role: 'main' }).n).toBe(1)
    expect(Step.parse({ reaction: 'ab' })).toEqual({ reaction: 'ab', dir: 'forward', times: 1 })
  })

  test('ukjente nøkler avvises (strengt skjema)', () => {
    const reaction = {
      id: 'ab',
      name: { nb: 'a til b', en: 'a to b' },
      enzyme: null,
      compartment: 'room',
      participants: [
        { m: 'a', side: 'in', role: 'main' },
        { m: 'b', side: 'out', role: 'main' },
      ],
      reversible: true,
      core: { oneLiner: 'x' },
      review: { status: 'draft' },
    }
    expect(Reaction.safeParse(reaction).success).toBe(true)
    expect(Reaction.safeParse({ ...reaction, reversibel: true }).success).toBe(false)
    expect(
      Reaction.safeParse({ ...reaction, participants: [reaction.participants[0]] }).success,
    ).toBe(false)
    expect(Reaction.safeParse({ ...reaction, review: undefined }).success).toBe(false)
  })

  test('layout: maler, nodenøkler og kompartmentformer', () => {
    const linear = PathwayLayout.parse({
      pathway: 'down',
      origin: [0, 0],
      template: { kind: 'linear', spacing: 100 },
      chain: ['a', 'b@room'],
      nodes: { c: { beside: 'a', offset: [-200, 0] } },
    })
    expect(linear.template).toEqual({ kind: 'linear', angle: 90, spacing: 100 })
    expect(linear.nodes.c.label).toBe('E')
    expect(linear.edges).toEqual({})

    const cycle = PathwayLayout.parse({
      pathway: 'ring',
      origin: [0, 0],
      template: { kind: 'cycle', radius: 300 },
    })
    expect(cycle.template).toEqual({
      kind: 'cycle',
      radius: 300,
      startAngle: -90,
      clockwise: true,
    })

    for (const template of [{ kind: 'spiral' }, { kind: 'linear' }, { kind: 'free', spacing: 1 }]) {
      expect(
        PathwayLayout.safeParse({ pathway: 'down', origin: [0, 0], template }).success,
        JSON.stringify(template),
      ).toBe(false)
    }
    expect(
      PathwayLayout.safeParse({
        pathway: 'down',
        origin: [0, 0],
        template: { kind: 'free' },
        chain: ['Not An Id'],
      }).success,
    ).toBe(false)

    expect(
      WorldLayout.safeParse({ size: [10, 10], compartments: { room: { rect: [0, 0, 10, 10] } } })
        .success,
    ).toBe(true)
    // en form må ha enten rect eller path
    expect(WorldLayout.safeParse({ size: [10, 10], compartments: { room: {} } }).success).toBe(
      false,
    )
    expect(
      WorldLayout.safeParse({
        size: [10, 10],
        compartments: { room: { rect: [0, 0, 10, 10], path: 'M0 0' } },
      }).success,
    ).toBe(false)
  })
})

/* ---------- laster ---------- */

describe('laster', () => {
  test('fiksturen lastes uten problemer', () => {
    expect(base.problems.map(formatProblem)).toEqual([])
    expect(base.graph.reactions.size).toBe(2)
    expect(base.graph.metabolites.size).toBe(7)
    expect(base.graph.layout.world?.size).toEqual([1000, 800])
    expect(base.graph.layout.pathways.get('down')?.chain).toEqual(['a', 'b', 'c'])
  })

  test('helt tomt innhold gir en tom graf uten problemer', () => {
    const { graph, problems } = buildFromFiles({})
    expect(problems).toEqual([])
    expect(graph.reactions.size).toBe(0)
    expect(graph.layout.world).toBeNull()
    expect(activePathways(graph)).toEqual([])
    expect(reviewCounts(graph).total).toBe(0)
    expect(pathwaySteps(emptyGraph(), 'down')).toEqual([])
  })

  test('tomme filer og filer med bare kommentarer er lov', () => {
    const { problems } = buildFromFiles({
      'content/metabolites.yaml': '',
      'content/reactions/empty.yaml': '# kommer senere\n',
    })
    expect(problems).toEqual([])
  })

  test('filplassering bestemmer typen', () => {
    expect(classifyFile('content/reactions/glycolysis.yaml')).toEqual({
      type: 'list',
      kind: 'reaction',
    })
    expect(classifyFile('/content/metabolites.yaml')).toEqual({ type: 'list', kind: 'metabolite' })
    expect(classifyFile('layout/world.yaml')).toEqual({ type: 'world' })
    expect(classifyFile('layout/glycolysis.yaml')).toEqual({ type: 'layout' })
    // Celletegningen og tilleggsfakta har egne skjemaer.
    expect(classifyFile('layout/cell.yaml')).toEqual({ type: 'cell' })
    expect(classifyFile('layout/cell.yml')).toEqual({ type: 'cell' })
    expect(classifyFile('layout/cell/x.yaml')).toEqual({ type: 'layout' })
    expect(classifyFile('content/facts.yaml')).toEqual({ type: 'facts' })
    expect(classifyFile('content/facts/x.yaml')).toBeNull()
    expect(classifyFile('content/reaksjoner/glykolyse.yaml')).toBeNull()
  })

  test('ukjent fil under content/ er en feil', () => {
    const { problems } = buildFromFiles(fixture({ 'content/reaksjoner/x.yaml': '[]' }))
    expect(problems).toHaveLength(1)
    expect(problems[0]).toMatchObject({ code: 'unknown-file', file: 'content/reaksjoner/x.yaml' })
  })

  test('ugyldig id: feilen navngir fil, innføring, linje og felt', () => {
    const bad = METABOLITES.replace('id: b,', 'id: Bad_Id,')
    const { problems } = parseContent(fixture({ 'content/metabolites.yaml': bad }))
    expect(problems).toHaveLength(1)
    expect(problems[0]).toMatchObject({
      severity: 'error',
      code: 'schema',
      file: 'content/metabolites.yaml',
      entity: 'metabolite:Bad_Id',
      path: 'id',
      line: 3,
    })
    expect(formatProblem(problems[0])).toContain(
      'content/metabolites.yaml:3 › metabolite:Bad_Id › id:',
    )
  })

  test('skrivefeil i en nøkkel: feilen peker på feltet', () => {
    const bad = REACTIONS.replace(
      '{ m: c, side: out, role: main }',
      '{ m: c, sid: out, role: main }',
    )
    const { problems } = parseContent(fixture({ 'content/reactions/test.yaml': bad }))
    const paths = problems.map((p) => `${p.entity} ${p.path}`)
    expect(paths).toContain('reaction:bc participants[1].side')
    expect(problems.every((p) => p.file === 'content/reactions/test.yaml')).toBe(true)
    expect(problems.some((p) => p.message.includes('sid'))).toBe(true)
  })

  test('komma i flytstil uten anførselstegn fanges av det strenge skjemaet', () => {
    const bad = `- { id: x, name: { nb: x-1,6-y, en: x }, kind: main }`
    const { problems } = parseContent({ 'content/metabolites.yaml': bad })
    expect(problems.length).toBeGreaterThan(0)
    expect(problems[0]).toMatchObject({ code: 'schema', entity: 'metabolite:x', path: 'name' })
  })

  test('YAML-syntaksfeil meldes med fil og linje', () => {
    const { problems, data } = parseContent({
      'content/metabolites.yaml': '- id: a\n  name: [a, b',
    })
    expect(problems[0]).toMatchObject({ code: 'yaml-syntax', file: 'content/metabolites.yaml' })
    expect(problems[0].line).toBeGreaterThan(0)
    expect(data.metabolites).toEqual([])
  })

  test('en innholdsfil må være en liste og en layoutfil ett objekt', () => {
    const { problems } = parseContent({
      'content/metabolites.yaml': 'id: a',
      'layout/down.yaml': '- pathway: down',
    })
    expect(codes(problems)).toEqual(['wrong-root', 'wrong-root'])
  })

  test('én ugyldig innføring stopper ikke resten av filen', () => {
    const bad = METABOLITES.replace('kind: regulator-only', 'kind: regulator')
    const { data, problems } = parseContent(fixture({ 'content/metabolites.yaml': bad }))
    expect(problems).toHaveLength(1)
    expect(problems[0]).toMatchObject({ entity: 'metabolite:knob', path: 'kind' })
    expect(data.metabolites.map((m) => m.id)).toEqual(['a', 'b', 'c', 'd', 'charged', 'spent'])
  })

  test('tilleggsfakta: leses fra content/facts.yaml, er utkast og deler id-rom med resten', () => {
    const facts = `
- { id: wall-width, about: tykkelsen på en vegg, value: ca. 5 nm, lecture: false, note: læreboktall }
- { id: wall-note, about: veggen, text: Veggen er tykk., lecture: false, review: { status: draft, note: læreboktall } }
- { id: a, about: krasj med metabolitten a, value: '1', lecture: false, note: læreboktall }
- { id: bad, about: mangler verdi, lecture: false, note: læreboktall }
- { id: both, about: både tall og setning, value: '1', text: Én., lecture: false, note: læreboktall }
`
    const { graph, problems } = buildFromFiles(fixture({ 'content/facts.yaml': facts }))
    expect(graph.facts.get('wall-width')).toMatchObject({
      value: 'ca. 5 nm',
      lecture: false,
      review: { status: 'draft' },
    })
    expect(graph.facts.get('wall-note')?.text).toBe('Veggen er tykk.')
    expect(codes(problems).sort()).toEqual(['duplicate-id', 'schema', 'schema'])
    expect(problems.filter((p) => p.code === 'schema').map((p) => `${p.entity} ${p.path}`)).toEqual(
      ['fact:bad value', 'fact:both value'],
    )
  })

  test('tilleggsfakta: «fra forelesning» krever en forelesning som kilde, et tillegg krever et notat', () => {
    const sources = `
- { id: lecture-one, kind: lecture, citation: Forelesning én, moduleWeek: 13 }
- { id: book, kind: textbook, citation: En lærebok }
`
    const fact = (rest: string) =>
      `- { id: wall-width, about: en vegg, value: ca. 5 nm, ${rest} }\n`
    const check = (rest: string) =>
      buildFromFiles({
        'content/sources.yaml': sources,
        'content/facts.yaml': fact(rest),
      }).problems.map((p) => `${p.code} ${p.path}`)
    // et tillegg uten notat sier ikke hvor det kommer fra
    expect(check('lecture: false')).toEqual(['schema note'])
    expect(check('lecture: false, note: læreboktall')).toEqual([])
    expect(check('lecture: false, review: { status: draft, note: læreboktall }')).toEqual([])
    // «fra forelesning» uten kilde ville fjernet merket «Ikke fra forelesning» uten dekning
    expect(check('lecture: true')).toEqual(['schema review.sources'])
    expect(check('lecture: true, review: { status: draft, sources: [{ source: book }] }')).toEqual([
      'fact-source review.sources',
    ])
    expect(
      check('lecture: true, review: { status: draft, sources: [{ source: lecture-one }] }'),
    ).toEqual([])
  })

  test('fagstoffet om celletegningen ligger i innholdet, som utkast og nesten bare tillegg', () => {
    const { graph } = loadGraph()
    // tallene i listen «Virkelige størrelser»
    for (const id of [
      'crista-junction-width',
      'hepatocyte-diameter',
      'lipid-bilayer-thickness',
      'nuclear-pore-diameter',
      'ribosome-diameter',
    ]) {
      expect(graph.facts.get(id)?.value, id).toBeDefined()
    }
    expect(graph.facts.size).toBeGreaterThan(5)
    // Omregningstallene og tellemåtene i regnskapet («Følg et molekyl», content/journeys) er
    // fakta fra forelesningene, og tykkelsen på lipidlaget, som står som påskrift i
    // membranfiguren i forelesningen om fettsyrer og fettsyresyntese (s. 2). Alt annet er
    // tillegg.
    const fromLecture = [
      'lipid-bilayer-thickness',
      'atp-per-nadh',
      'atp-per-fadh2',
      'gtp-counted-as-atp',
      'fatty-acid-activation-two-atp',
      'urea-cycle-four-atp',
    ]
    for (const fact of graph.facts.values()) {
      expect(fact.lecture, fact.id).toBe(fromLecture.includes(fact.id))
      expect(fact.review.status, fact.id).toBe('draft')
      expect(fact.note ?? fact.review.note, fact.id).toBeTruthy()
      if (fact.lecture) {
        const kinds = fact.review.sources.map((ref) => graph.sources.get(ref.source)?.kind)
        expect(kinds, fact.id).toContain('lecture')
      }
    }
  })

  test('det ekte innholdet i repoet lastes uten feil', () => {
    const { graph, problems } = loadGraph()
    expect(errorsOf(problems).map(formatProblem)).toEqual([])
    for (const id of [
      'extracellular',
      'plasma-membrane',
      'cytosol',
      'omm',
      'ims',
      'imm',
      'matrix',
    ]) {
      expect(graph.compartments.has(id), id).toBe(true)
    }
    expect(graph.sources.size).toBeGreaterThan(0)
  })
})

/* ---------- regler ---------- */

describe('regler', () => {
  test('feilstavet metabolitt-id i en reaksjon', () => {
    const bad = REACTIONS.replace(
      '{ m: c, side: out, role: main }',
      '{ m: cc, side: out, role: main }',
    )
    const { problems } = buildFromFiles(fixture({ 'content/reactions/test.yaml': bad }))
    const hit = problems.find((p) => p.code === 'unknown-reference')
    expect(hit).toMatchObject({
      severity: 'error',
      file: 'content/reactions/test.yaml',
      entity: 'reaction:bc',
      path: 'participants[1].m',
    })
    expect(hit?.message).toContain('cc')
  })

  test('ukjent enzym, kompartment, kilde, regulator og isoform', () => {
    const bad = REACTIONS.replace('enzyme: bc-enzyme', 'enzyme: nope-enzyme')
      .replace(
        'compartment: room\n  participants:\n    - { m: b,',
        'compartment: attic\n  participants:\n    - { m: b,',
      )
      .replace('by: knob', 'by: lever')
      .replace('isozyme: ab-slow', 'isozyme: ab-fast')
      .replace(
        'oneLiner: Andre trinn.\n  review: { status: draft }',
        'oneLiner: Andre trinn.\n  review: { status: draft, sources: [{ source: ghost-book }] }',
      )
    const { problems } = buildFromFiles(fixture({ 'content/reactions/test.yaml': bad }))
    const refs = problems
      .filter((p) => p.code === 'unknown-reference')
      .map((p) => `${p.entity} ${p.path}`)
    expect(refs).toEqual([
      'reaction:ab regulation[0].by',
      'reaction:ab regulation[0].isozyme',
      'reaction:bc enzyme',
      'reaction:bc compartment',
      'reaction:bc review.sources[0].source',
    ])
  })

  test('ukjent reaksjon i en vei og ukjent vei i en stubb', () => {
    const pathways = PATHWAYS.replace('- { reaction: bc }', '- { reaction: bd }')
    const layout = LAYOUT_DOWN.replace('toPathway: elsewhere', 'toPathway: nowhere')
    const { problems } = buildFromFiles(
      fixture({ 'content/pathways.yaml': pathways, 'layout/down.yaml': layout }),
    )
    const refs = problems
      .filter((p) => p.code === 'unknown-reference')
      .map((p) => `${p.file} ${p.entity} ${p.path}`)
    expect(refs).toContain('content/pathways.yaml pathway:down steps[1].reaction')
    expect(refs).toContain('layout/down.yaml layout:down ports[0].toPathway')
  })

  test('duplikat id i samme type og på tvers av typer', () => {
    const sameKind = buildFromFiles(
      fixture({
        'content/metabolites/extra.yaml': '- { id: a, name: { nb: a2, en: a2 }, kind: main }',
      }),
    )
    const dup = sameKind.problems.filter((p) => p.code === 'duplicate-id')
    expect(dup).toHaveLength(1)
    expect(dup[0]).toMatchObject({ file: 'content/metabolites/extra.yaml', entity: 'metabolite:a' })
    expect(dup[0].message).toContain('content/metabolites.yaml')
    // første forekomst vinner i grafen
    expect(sameKind.graph.metabolites.get('a')?.name.nb).toBe('a')

    const crossKind = buildFromFiles(
      fixture({
        'content/metabolites/extra.yaml': '- { id: ab, name: { nb: ab, en: ab }, kind: main }',
      }),
    )
    const cross = crossKind.problems.filter((p) => p.code === 'duplicate-id')
    expect(cross).toHaveLength(1)
    expect(cross[0].message).toContain('på tvers av typer')
  })

  test('baklengs trinn på en irreversibel reaksjon er en feil', () => {
    const pathways = PATHWAYS.replace(
      'steps:\n    - { reaction: ab }\n    - { reaction: bc }\n  net: { a: -1, c: 1, charged: -1, spent: 1 }',
      'steps:\n    - { reaction: bc, dir: reverse }\n    - { reaction: ab, dir: reverse }\n  net: { a: 1, c: -1, charged: 1, spent: -1 }',
    )
    const { problems } = buildFromFiles(
      fixture({
        'content/pathways.yaml': pathways,
        'layout/down.yaml': LAYOUT_DOWN.replace('chain: [a, b, c]', 'chain: [c, b, a]'),
      }),
    )
    expect(errorsOf(problems)).toHaveLength(1)
    expect(problems[0]).toMatchObject({
      code: 'reverse-irreversible',
      file: 'content/pathways.yaml',
      entity: 'pathway:down',
      path: 'steps[1].dir',
    })
  })

  test('baklengs trinn på en reversibel reaksjon er lov, og sammenhengen følger retningen', () => {
    const pathways = PATHWAYS.replace(
      'steps:\n    - { reaction: ab }\n    - { reaction: bc }\n  net: { a: -1, c: 1, charged: -1, spent: 1 }',
      'steps:\n    - { reaction: bc, dir: reverse }\n  net: { c: -1, b: 1 }',
    )
    const { problems, graph } = buildFromFiles(
      fixture({
        'content/pathways.yaml': pathways,
        'layout/down.yaml': LAYOUT_DOWN.replace('chain: [a, b, c]', 'chain: [c, b]').replace(
          '  ab: { side: left }',
          '  bc: { side: left }',
        ),
      }),
    )
    expect(problems.map(formatProblem)).toEqual([])
    const [step] = pathwaySteps(graph, 'down')
    expect(step.substrates.map((p) => p.m)).toEqual(['c'])
    expect(step.products.map((p) => p.m)).toEqual(['b'])
  })

  test('brutt sammenheng mellom to trinn', () => {
    const pathways = PATHWAYS.replace(
      'steps:\n    - { reaction: ab }\n    - { reaction: bc }',
      'steps:\n    - { reaction: bc }\n    - { reaction: ab }',
    )
    const { graph } = buildFromFiles(fixture({ 'content/pathways.yaml': pathways }))
    const hits = validateGraph(graph).filter((p) => p.code === 'continuity')
    expect(hits).toHaveLength(1)
    expect(hits[0]).toMatchObject({ entity: 'pathway:down', path: 'steps[1]' })
    expect(hits[0].message).toContain('trinn 2')
  })

  test('konservert par: brukes den ene, må den andre dannes', () => {
    const missing = REACTIONS.replace('    - { m: spent, side: out, role: co }\n', '')
    const a = buildFromFiles(fixture({ 'content/reactions/test.yaml': missing }))
    const hitA = a.problems.find((p) => p.code === 'conserved-pair')
    expect(hitA).toMatchObject({ entity: 'reaction:ab', file: 'content/reactions/test.yaml' })

    const wrongCount = REACTIONS.replace(
      '{ m: spent, side: out, role: co }',
      '{ m: spent, side: out, role: co, n: 2 }',
    )
    const b = buildFromFiles(fixture({ 'content/reactions/test.yaml': wrongCount }))
    expect(codes(b.problems)).toContain('conserved-pair')

    const skipped = missing.replace(
      '  reversible: false',
      '  reversible: false\n  skipChecks: { which: [pairs], reason: Testen slår av sjekken. }',
    )
    const c = buildFromFiles(fixture({ 'content/reactions/test.yaml': skipped }))
    expect(codes(c.problems)).not.toContain('conserved-pair')
  })

  test('par må være gjensidige', () => {
    const bad = METABOLITES.replace('kind: currency, pairedWith: charged', 'kind: currency')
    const { problems } = buildFromFiles(fixture({ 'content/metabolites.yaml': bad }))
    expect(problems.find((p) => p.code === 'unpaired-metabolite')).toMatchObject({
      entity: 'metabolite:charged',
      path: 'pairedWith',
    })
  })

  test('karbonregnskapet sjekkes når alle hovedstoffer har carbons', () => {
    const bad = METABOLITES.replace(
      'id: c, name: { nb: c, en: c }, kind: main, carbons: 2',
      'id: c, name: { nb: c, en: c }, kind: main, carbons: 3',
    )
    const { problems } = buildFromFiles(fixture({ 'content/metabolites.yaml': bad }))
    expect(problems.find((p) => p.code === 'carbon-balance')).toMatchObject({
      entity: 'reaction:bc',
    })

    const unknown = METABOLITES.replace(
      'id: c, name: { nb: c, en: c }, kind: main, carbons: 2',
      'id: c, name: { nb: c, en: c }, kind: main',
    )
    const ok = buildFromFiles(fixture({ 'content/metabolites.yaml': unknown }))
    expect(codes(ok.problems)).not.toContain('carbon-balance')
  })

  test('håndskrevet net må stemme med det utregnede', () => {
    const wrong = PATHWAYS.replace(
      'net: { a: -1, c: 1, charged: -1, spent: 1 }',
      'net: { a: -1, c: 2 }',
    )
    const a = buildFromFiles(fixture({ 'content/pathways.yaml': wrong }))
    const hit = a.problems.find((p) => p.code === 'net-mismatch')
    expect(hit).toMatchObject({ entity: 'pathway:down', path: 'net.c' })

    // et glemt eller feil `times` gir et mellomprodukt til overs
    const times = PATHWAYS.replace('- { reaction: bc }', '- { reaction: bc, times: 2 }')
    const b = buildFromFiles(fixture({ 'content/pathways.yaml': times }))
    const messages = b.problems.filter((p) => p.code === 'net-mismatch').map((p) => p.message)
    expect(messages.some((m) => m.includes('−1 b'))).toBe(true)

    // hovedstoffer som ikke går i null må stå i net
    const empty = PATHWAYS.replace('net: { a: -1, c: 1, charged: -1, spent: 1 }', 'net: {}')
    const c = buildFromFiles(fixture({ 'content/pathways.yaml': empty }))
    expect(c.problems.filter((p) => p.code === 'net-mismatch')).toHaveLength(2)
  })

  test('en aktiv vei må ha trinn', () => {
    const bad = PATHWAYS.replace('  status: planned\n  review', '  status: active\n  review')
    expect(bad).not.toBe(PATHWAYS)
    const { problems } = buildFromFiles(fixture({ 'content/pathways.yaml': bad }))
    expect(problems.map((p) => `${p.code} ${p.entity}`)).toEqual([
      'active-no-steps pathway:elsewhere',
    ])
  })

  test('en reaksjon i en aktiv vei må ha hovedstoff på begge sider', () => {
    const bad = REACTIONS.replace(
      '    - { m: c, side: out, role: main }',
      '    - { m: c, side: out, role: co }',
    )
    const { problems } = buildFromFiles(fixture({ 'content/reactions/test.yaml': bad }))
    const hit = problems.find((p) => p.code === 'no-main-participant')
    expect(hit).toMatchObject({ severity: 'error', entity: 'reaction:bc', path: 'participants' })
    expect(hit?.message).toContain('produktsiden')
  })

  test('en planlagt vei kan ikke ha trinn', () => {
    const bad = PATHWAYS.replace(
      'status: planned',
      'status: planned\n  steps:\n    - { reaction: bc }',
    )
    const { problems } = buildFromFiles(fixture({ 'content/pathways.yaml': bad }))
    expect(codes(errorsOf(problems))).toEqual(['planned-has-steps'])
  })

  describe('layout', () => {
    test('aktiv vei uten layoutfil gir bare en advarsel', () => {
      const files = fixture()
      delete files['layout/down.yaml']
      const { problems } = buildFromFiles(files)
      expect(errorsOf(problems)).toEqual([])
      expect(warningsOf(problems)).toHaveLength(1)
      expect(problems[0]).toMatchObject({ code: 'layout-missing', entity: 'pathway:down' })
    })

    test('hovedstoff uten node', () => {
      const layout = LAYOUT_DOWN.replace('chain: [a, b, c]', 'chain: [a, b]').replace(
        '{ from: c,',
        '{ from: b,',
      )
      const { problems } = buildFromFiles(fixture({ 'layout/down.yaml': layout }))
      expect(problems).toHaveLength(1)
      expect(problems[0]).toMatchObject({
        code: 'layout-node-missing',
        file: 'layout/down.yaml',
        entity: 'layout:down',
      })
      expect(problems[0].message).toContain('«c»')
    })

    test('node og kant som veien ikke bruker', () => {
      const layout = LAYOUT_DOWN.replace('chain: [a, b, c]', 'chain: [a, b, c, d]').replace(
        '  ab: { side: left }',
        '  ab: { side: left }\n  cd: {}',
      )
      const { problems } = buildFromFiles(fixture({ 'layout/down.yaml': layout }))
      expect(problems.map((p) => `${p.code} ${p.path}`)).toEqual([
        'layout-node-unused chain[3]',
        'layout-edge-unused edges.cd',
      ])
    })

    test('ukjent metabolitt og ukjent kompartment i en nodenøkkel', () => {
      const layout = LAYOUT_DOWN.replace('chain: [a, b, c]', 'chain: [a, b, c, zz, a@attic]')
      const { problems } = buildFromFiles(fixture({ 'layout/down.yaml': layout }))
      expect(problems.map((p) => `${p.code} ${p.path}`)).toEqual([
        'unknown-reference chain[3]',
        'unknown-reference chain[4]',
      ])
    })

    test('node utenfor kjeden må ha at eller beside', () => {
      const side = (node: string) =>
        LAYOUT_DOWN.replace('chain: [a, b, c]', 'chain: [a, b]').replace(
          '  b: { label: W }',
          `  b: { label: W }\n  c: ${node}`,
        )
      const ok = buildFromFiles(
        fixture({ 'layout/down.yaml': side('{ beside: b, offset: [-200, 0] }') }),
      )
      expect(ok.problems.map(formatProblem)).toEqual([])
      const unplaced = buildFromFiles(fixture({ 'layout/down.yaml': side('{ label: W }') }))
      expect(codes(unplaced.problems)).toEqual(['layout-node-unplaced'])
      const dangling = buildFromFiles(fixture({ 'layout/down.yaml': side('{ beside: d }') }))
      expect(dangling.problems.map((p) => `${p.code} ${p.path}`)).toEqual([
        'unknown-reference nodes.c.beside',
      ])
    })

    test('beside som går i ring gir feil, ikke noder som forsvinner stille', () => {
      const layout = LAYOUT_DOWN.replace('chain: [a, b, c]', 'chain: [a]').replace(
        '  b: { label: W }',
        '  b: { beside: c }\n  c: { beside: b }',
      )
      const { problems } = buildFromFiles(fixture({ 'layout/down.yaml': layout }))
      expect(problems.map((p) => `${p.code} ${p.path}`)).toEqual([
        'layout-node-unplaced nodes.b.beside',
        'layout-node-unplaced nodes.c.beside',
      ])
      // En kjede som ender på en plassert node, er i orden.
      const ok = LAYOUT_DOWN.replace('chain: [a, b, c]', 'chain: [a]').replace(
        '  b: { label: W }',
        '  b: { beside: c }\n  c: { beside: a, offset: [0, 300] }',
      )
      expect(buildFromFiles(fixture({ 'layout/down.yaml': ok })).problems).toEqual([])
    })

    test('layoutfilen må hete det samme som veien', () => {
      const files = fixture()
      files['layout/typo.yaml'] = files['layout/down.yaml']
      delete files['layout/down.yaml']
      const { problems } = buildFromFiles(files)
      expect(problems.map((p) => `${p.code} ${p.file}`)).toEqual([
        'layout-file-name layout/typo.yaml',
      ])
      expect(problems[0].message).toContain('layout/down.yaml')
    })

    test('et trinn som ikke kan tegnes, gir en advarsel når alt annet er i orden', () => {
      // Stoffet er plassert i et annet kompartment enn reaksjonen går i.
      const layout = LAYOUT_DOWN.replace('chain: [a, b, c]', 'chain: [a, b, c@attic]').replace(
        '{ from: c,',
        '{ from: c@attic,',
      )
      const compartments = `${COMPARTMENTS}
- id: attic
  name: { nb: loft, en: attic }
  kind: space
`
      const { problems } = buildFromFiles(
        fixture({ 'layout/down.yaml': layout, 'content/compartments.yaml': compartments }),
      )
      expect(problems.map((p) => `${p.severity} ${p.code} ${p.entity}`)).toEqual([
        'warning layout-edge-skipped reaction:bc',
      ])
    })

    test('malen free krever at på hver kjedenode', () => {
      const layout = LAYOUT_DOWN.replace(
        'template: { kind: linear, spacing: 160 }',
        'template: { kind: free }',
      ).replace('  b: { label: W }', '  a: { at: [0, 0] }\n  b: { at: [0, 100], label: W }')
      const { problems } = buildFromFiles(fixture({ 'layout/down.yaml': layout }))
      expect(problems.map((p) => `${p.code} ${p.path}`)).toEqual(['layout-node-unplaced nodes.c'])
    })

    test('en node plasseres i nøyaktig én layout; andre veier bruker den eller en ghost', () => {
      const pathways = `${PATHWAYS}
- id: back
  name: { nb: tilbake, en: back }
  status: active
  steps:
    - { reaction: bc, dir: reverse }
  net: { c: -1, b: 1 }
  review: { status: draft }
`
      const shared = buildFromFiles(
        fixture({
          'content/pathways.yaml': pathways,
          // tom layout: b og c er allerede plassert av «down»
          'layout/back.yaml': 'pathway: back\norigin: [500, 100]\ntemplate: { kind: free }',
        }),
      )
      expect(shared.problems.map(formatProblem)).toEqual([])

      const ghost = buildFromFiles(
        fixture({
          'content/pathways.yaml': pathways,
          'layout/back.yaml':
            'pathway: back\norigin: [500, 100]\ntemplate: { kind: free }\nghosts:\n  - { node: c, at: [0, 0] }\n  - { node: b, at: [0, 100], label: W }',
        }),
      )
      expect(ghost.problems.map(formatProblem)).toEqual([])

      const twice = buildFromFiles(
        fixture({
          'content/pathways.yaml': pathways,
          'layout/back.yaml':
            'pathway: back\norigin: [500, 100]\ntemplate: { kind: linear, spacing: 100 }\nchain: [c, b]',
        }),
      )
      // Layoutfilene leses i alfabetisk rekkefølge, så «back» kom først og «down» får feilen.
      expect(twice.problems.map((p) => `${p.code} ${p.entity} ${p.path}`)).toEqual([
        'layout-node-duplicate layout:down chain',
        'layout-node-duplicate layout:down chain',
      ])
      expect(twice.problems[0].message).toContain('«back»')
    })
  })
})

/* ---------- spørringer ---------- */

describe('graf', () => {
  const { graph } = base

  test('oppslag på id', () => {
    expect(reactionById(graph, 'ab')?.reversible).toBe(false)
    expect(reactionById(graph, 'zz')).toBeUndefined()
    expect(findEntity(graph, 'ab')?.kind).toBe('reaction')
    expect(findEntity(graph, 'ab-enzyme')?.kind).toBe('enzyme')
    expect(findEntity(graph, 'a')?.kind).toBe('metabolite')
    expect(findEntity(graph, 'down')?.kind).toBe('pathway')
    expect(findEntity(graph, 'room')?.kind).toBe('compartment')
    expect(findEntity(graph, 'zz')).toBeUndefined()
  })

  test('produsenter og forbrukere av en metabolitt', () => {
    expect(producersOf(graph, 'b').map((r) => r.id)).toEqual(['ab'])
    expect(consumersOf(graph, 'b').map((r) => r.id)).toEqual(['bc'])
    expect(reactionsOfMetabolite(graph, 'b').map((r) => r.id)).toEqual(['bc', 'ab'])
    expect(producersOf(graph, 'a')).toEqual([])
    expect(consumersOf(graph, 'zz')).toEqual([])
  })

  test('substrater og produkter følger retningen', () => {
    const ab = graph.reactions.get('ab')!
    expect(substratesOf(ab).map((p) => p.m)).toEqual(['a', 'charged'])
    expect(substratesOf(ab, 'forward', 'main').map((p) => p.m)).toEqual(['a'])
    expect(productsOf(ab, 'forward', 'co').map((p) => p.m)).toEqual(['spent'])
    expect(substratesOf(ab, 'reverse', 'main').map((p) => p.m)).toEqual(['b'])
    expect(productsOf(ab, 'reverse').map((p) => p.m)).toEqual(['a', 'charged'])
  })

  test('trinnene i en vei i rekkefølge', () => {
    const steps = pathwaySteps(graph, 'down')
    expect(steps.map((s) => [s.number, s.reaction.id, s.enzyme?.id])).toEqual([
      [1, 'ab', 'ab-enzyme'],
      [2, 'bc', 'bc-enzyme'],
    ])
    expect(steps[0].coSubstrates.map((p) => p.m)).toEqual(['charged'])
    expect(steps[0].coProducts.map((p) => p.m)).toEqual(['spent'])
    expect(pathwaySteps(graph, 'elsewhere')).toEqual([])
    expect(pathwaySteps(graph, 'zz')).toEqual([])
    expect(pathwayMetabolites(graph, 'down')).toEqual(['a', 'b', 'c'])
    expect(pathwayMetabolites(graph, 'down', 'co')).toEqual(['charged', 'spent'])
  })

  test('kryssoppslag: enzym, regulator og vei', () => {
    expect(reactionsOfEnzyme(graph, 'ab-enzyme').map((r) => r.id)).toEqual(['ab'])
    expect(regulatedBy(graph, 'knob').map((h) => [h.reaction.id, h.regulation.effect])).toEqual([
      ['ab', 'inhibits'],
    ])
    expect(pathwaysOfReaction(graph, 'bc').map((h) => [h.pathway.id, h.index])).toEqual([
      ['down', 1],
    ])
    expect(activePathways(graph).map((p) => p.id)).toEqual(['down'])
  })

  test('layout-hjelpere', () => {
    expect(parseNodeKey('a')).toEqual({ id: 'a' })
    expect(parseNodeKey('a@room')).toEqual({ id: 'a', compartment: 'room' })
    const layout = graph.layout.pathways.get('down')!
    expect(placedNodeKeys(layout)).toEqual(['a', 'b', 'c'])
  })

  test('teller utkast og sjekket; planlagte veier telles ikke', () => {
    const counts = reviewCounts(graph)
    // 2 kompartmenter + 7 metabolitter + 2 enzymer + 2 reaksjoner + 1 aktiv vei
    expect(counts).toMatchObject({ draft: 14, checked: 0, total: 14 })
    expect(counts.byKind.pathway).toEqual({ draft: 1, checked: 0 })

    const checked = REACTIONS.replace(
      'oneLiner: Andre trinn.\n  review: { status: draft }',
      'oneLiner: Andre trinn.\n  review: { status: checked, sources: [{ source: test-book, loc: kap. 1 }], checkedOn: 2026-11-18 }',
    )
    const after = buildFromFiles(fixture({ 'content/reactions/test.yaml': checked }))
    expect(after.problems).toEqual([])
    expect(reviewCounts(after.graph)).toMatchObject({ draft: 13, checked: 1 })
  })

  test('navn vises som «nb (en, abbr)»', () => {
    expect(fullName({ nb: 'rom', en: 'room', aliases: [] })).toBe('rom (room)')
    expect(fullName({ nb: 'ab-ase', en: 'ab-ase', abbr: 'ABase', aliases: [] })).toBe(
      'ab-ase (ABase)',
    )
    expect(fullName({ nb: 'cytosol', en: 'Cytosol', aliases: [] })).toBe('cytosol')
    expect(shortName({ nb: 'ab-ase', en: 'ab-ase', abbr: 'ABase', aliases: [] })).toBe('ABase')
    expect(shortName({ nb: 'rom', en: 'room', aliases: [] })).toBe('rom')
    expect(allNames({ nb: 'rom', en: 'room', abbr: 'R', aliases: ['kammer', 'Rom'] })).toEqual([
      'rom',
      'room',
      'R',
      'kammer',
    ])
  })
})

/* ---------- energiregnskap ---------- */

describe('energiregnskap', () => {
  const { graph } = base
  const ab = graph.reactions.get('ab')!

  test('én reaksjon: retning og antall ganger', () => {
    expect(reactionLedger(ab)).toEqual({ a: -1, charged: -1, b: 1, spent: 1 })
    expect(reactionLedger(ab, 'reverse')).toEqual({ a: 1, charged: 1, b: -1, spent: -1 })
    expect(reactionLedger(ab, 'forward', 2)).toEqual({ a: -2, charged: -2, b: 2, spent: 2 })
  })

  test('en hel vei: mellomprodukter går i null og forsvinner', () => {
    expect(pathwayLedger(graph, 'down')).toEqual({ a: -1, charged: -1, c: 1, spent: 1 })
    expect(pathwayLedger(graph, 'elsewhere')).toEqual({})
    expect(pathwayLedger(graph, 'zz')).toEqual({})
  })

  test('løpende regnskap trinn for trinn', () => {
    const steps = graph.pathways.get('down')!.steps
    expect(runningLedger(graph, steps)).toEqual([
      { a: -1, charged: -1, b: 1, spent: 1 },
      { a: -1, charged: -1, c: 1, spent: 1 },
    ])
  })

  test('summering, skalering og brøker uten flyttallsstøy', () => {
    expect(addLedgers({ a: 1, b: -1 }, { a: -1, c: 0.5 }, { c: 0.5 })).toEqual({ b: -1, c: 1 })
    expect(scaleLedger({ a: 0.1, b: -1 }, 3)).toEqual({ a: 0.3, b: -3 })
    expect(addLedgers({ a: 0.1 }, { a: 0.2 }, { a: -0.3 })).toEqual({})
  })

  test('sammenligning med håndskrevet net', () => {
    const computed = pathwayLedger(graph, 'down')
    expect(compareNet({ a: -1, c: 1 }, computed)).toEqual([])
    expect(compareNet({ a: -1, c: 2, b: 1 }, computed)).toEqual([
      { id: 'c', declared: 2, computed: 1 },
      { id: 'b', declared: 1, computed: 0 },
    ])
  })

  test('visningsliste: forbruk først, hovedstoffer før kofaktorer', () => {
    const entries = ledgerEntries(graph, pathwayLedger(graph, 'down'))
    expect(entries.map((e) => [e.id, e.amount])).toEqual([
      ['a', -1],
      ['charged', -1],
      ['c', 1],
      ['spent', 1],
    ])
    expect(entries[0].metabolite?.kind).toBe('main')
  })
})

/* ---------- utheving i strukturformlene ---------- */

describe('structureChange: utheving i strukturformlene', () => {
  /** Reaksjonen `ab` med en structureChange satt inn foran `review`. */
  const withChange = (change: string) =>
    REACTIONS.replace(
      'note: Oppdiktet. }\n  review: { status: draft }',
      `note: Oppdiktet. }\n  structureChange:\n${change}\n  review: { status: draft }`,
    )
  const files = (change: string) => fixture({ 'content/reactions/test.yaml': withChange(change) })

  /** Oppdiktede strukturer: a har taggene o1 og hydroxyl, b har o1 og phosphate-1. */
  const STRUCTURES: StructureTagIndex = new Map([
    ['a', new Set(['c1', 'o1', 'hydroxyl'])],
    ['b', new Set(['c1', 'o1', 'phosphate-1'])],
  ])

  const GOOD = '    highlight:\n      a: [o1]\n      b: [o1, phosphate-1]'

  test('fiksturen er endret (ellers tester ingenting under noe)', () => {
    expect(withChange(GOOD)).toContain('structureChange:')
  })

  test('skjemaet: standardverdier er egen nummerering og utkast', () => {
    const { graph, problems } = buildFromFiles(files(GOOD), STRUCTURES)
    expect(problems.map(formatProblem)).toEqual([])
    const change = graph.reactions.get('ab')?.structureChange
    expect(change?.highlight).toEqual({ a: ['o1'], b: ['o1', 'phosphate-1'] })
    expect(change?.numbering).toBe('own')
    expect(change?.review.status).toBe('draft')
    // En reaksjon uten feltet har ingenting å utheve.
    expect(graph.reactions.get('bc')?.structureChange).toBeUndefined()
  })

  test('skjemaet avviser tom utheving, tom tagliste, tagg som ikke er kebab-case og ukjent nummerering', () => {
    for (const bad of [
      '    highlight: {}',
      '    highlight: {}\n    numbering: origin',
      '    highlight:\n      a: []',
      '    highlight:\n      a: [O1]',
      '    highlight:\n      a: [o1]\n    numbering: hexose',
      '    highlight:\n      a: [o1]\n    colour: red',
    ]) {
      const { problems } = buildFromFiles(files(bad), STRUCTURES)
      expect(codes(problems), bad).toContain('schema')
    }
  })

  test('metabolitten må være hovedstoff i reaksjonen', () => {
    // c er ikke med i reaksjonen, og charged er med, men som kofaktor.
    const bad = '    highlight:\n      a: [o1]\n      c: [o1]\n      charged: [o1]'
    const { problems } = buildFromFiles(files(bad), STRUCTURES)
    const hits = problems.filter((p) => p.code === 'highlight-not-participant')
    expect(hits.map((p) => `${p.entity} ${p.path}`)).toEqual([
      'reaction:ab structureChange.highlight.c',
      'reaction:ab structureChange.highlight.charged',
    ])
    expect(hits[0]).toMatchObject({ severity: 'error', file: 'content/reactions/test.yaml' })
    // Regelen gjelder også når strukturene ikke er lastet (oppdiktet innhold i andre tester).
    expect(codes(buildFromFiles(files(bad)).problems)).toContain('highlight-not-participant')
  })

  test('metabolitten må ha en strukturformel', () => {
    const onlyA: StructureTagIndex = new Map([['a', new Set(['o1'])]])
    const { problems } = buildFromFiles(files(GOOD), onlyA)
    const hits = problems.filter((p) => p.code === 'highlight-no-structure')
    expect(hits.map((p) => p.path)).toEqual(['structureChange.highlight.b'])
    expect(hits[0].message).toContain('structures/b.yaml')
  })

  test('hver tagg må finnes i den metabolittens struktur', () => {
    // phosphate-1 finnes i b, men ikke i a. «hydroxy» er en skrivefeil.
    const bad = '    highlight:\n      a: [o1, phosphate-1]\n      b: [hydroxy, o1]'
    const { problems } = buildFromFiles(files(bad), STRUCTURES)
    const hits = problems.filter((p) => p.code === 'highlight-unknown-tag')
    expect(hits.map((p) => p.path)).toEqual([
      'structureChange.highlight.a[1]',
      'structureChange.highlight.b[0]',
    ])
    expect(hits[0].message).toContain('phosphate-1')
    // Meldingen lister taggene som faktisk finnes, så feilen er lett å rette.
    expect(hits[0].message).toContain('c1, hydroxyl, o1')
    expect(hits[1].message).toContain('hydroxy')
  })

  test('uten lastede strukturer sjekkes ikke taggene', () => {
    const bad = '    highlight:\n      a: [finnes-ikke]'
    const { graph, problems } = buildFromFiles(files(bad))
    expect(codes(problems)).not.toContain('highlight-unknown-tag')
    expect(codes(checkStructureChanges(graph, STRUCTURES))).toEqual(['highlight-unknown-tag'])
  })

  test('numbering: origin krever opphavsnumre i tegningene til alle hovedstoffene', () => {
    const origin = `${GOOD}\n    numbering: origin`
    // Bare a har opphavsnumre. b har tegning, men ingen numre å vise.
    const onlyA: StructureOriginIndex = new Set(['a'])
    const { problems } = buildFromFiles(files(origin), STRUCTURES, onlyA)
    const hits = problems.filter((p) => p.code === 'highlight-no-origin')
    expect(hits.map((p) => `${p.entity} ${p.path}`)).toEqual([
      'reaction:ab structureChange.numbering',
    ])
    expect(hits[0]).toMatchObject({ severity: 'error' })
    expect(hits[0].message).toContain('«b»')
    // Har begge opphavsnumre, er det i orden. Det samme gjelder egen nummerering.
    const both: StructureOriginIndex = new Set(['a', 'b'])
    expect(codes(buildFromFiles(files(origin), STRUCTURES, both).problems)).not.toContain(
      'highlight-no-origin',
    )
    expect(codes(buildFromFiles(files(GOOD), STRUCTURES, new Set()).problems)).not.toContain(
      'highlight-no-origin',
    )
    // Uten registeret (oppdiktet innhold i andre tester) sjekkes det ikke.
    expect(codes(buildFromFiles(files(origin), STRUCTURES).problems)).not.toContain(
      'highlight-no-origin',
    )
  })

  test('kilder i structureChange.review må finnes', () => {
    const bad = `${GOOD}\n    review: { status: draft, sources: [{ source: ghost-book }] }`
    const { problems } = buildFromFiles(files(bad), STRUCTURES)
    const hit = problems.find((p) => p.code === 'unknown-reference')
    expect(hit?.path).toBe('structureChange.review.sources[0].source')
  })

  test('det ekte innholdet valideres mot de ekte strukturformlene', () => {
    const index = structureTagIndex()
    expect(index.size).toBeGreaterThanOrEqual(12)
    expect(index.get('glucose-6-phosphate')?.has('phosphate-6')).toBe(true)
    const origins = structureOriginIndex()
    // Opphavsnumre finnes fra glukose til og med triosene, ikke lenger ned.
    expect(origins.has('fructose-1-6-bisphosphate')).toBe(true)
    expect(origins.has('glyceraldehyde-3-phosphate')).toBe(true)
    expect(origins.has('3-phosphoglycerate')).toBe(false)
    const { graph } = loadGraph()
    expect(checkStructureChanges(graph, index, origins)).toEqual([])
    // Heksosens numre på et trinn etter triosene ville gitt tegninger uten karbonnumre.
    const pgk = graph.reactions.get('phosphoglycerate-kinase')
    if (!pgk?.structureChange) throw new Error('phosphoglycerate-kinase mangler structureChange')
    const moved = new Map(graph.reactions)
    moved.set(pgk.id, { ...pgk, structureChange: { ...pgk.structureChange, numbering: 'origin' } })
    expect(codes(checkStructureChanges({ ...graph, reactions: moved }, index, origins))).toEqual([
      'highlight-no-origin',
      'highlight-no-origin',
    ])
    // Samme innhold mot et register uten tagger gir feil for hver utheving.
    const empty: StructureTagIndex = new Map([...index.keys()].map((id) => [id, new Set()]))
    expect(checkStructureChanges(graph, empty).length).toBeGreaterThan(10)
  })
})

/* ---------- atomer i strukturformlene: align, koenzymer og layout ---------- */

describe('atom-id-er i innholdet: align, structures på koenzymer og structure.atom', () => {
  /** Oppdiktede strukturer: a og b har atomene C1 og C2, «ring» er et frittstående koenzym. */
  const ATOMS: StructureAtomIndex = new Map([
    ['a', new Set(['C1', 'C2', 'O1'])],
    ['b', new Set(['C1', 'C2', 'P1'])],
    ['ring', new Set(['N1'])],
  ])
  const TAGS: StructureTagIndex = new Map([
    ['a', new Set(['o1'])],
    ['b', new Set(['o1'])],
  ])
  const withChange = (change: string) =>
    REACTIONS.replace(
      'note: Oppdiktet. }\n  review: { status: draft }',
      `note: Oppdiktet. }\n  structureChange:\n${change}\n  review: { status: draft }`,
    )
  const reactions = (change: string) =>
    fixture({ 'content/reactions/test.yaml': withChange(change) })
  const HIGHLIGHT = '    highlight:\n      a: [o1]'

  test('align: standard er tom, og atomene leses som de står', () => {
    const plain = buildFromFiles(reactions(HIGHLIGHT), TAGS, undefined, ATOMS)
    expect(plain.problems.map(formatProblem)).toEqual([])
    expect(plain.graph.reactions.get('ab')?.structureChange?.align).toEqual({})
    const aligned = buildFromFiles(
      reactions(`${HIGHLIGHT}\n    align: { a: C2, b: C1 }`),
      TAGS,
      undefined,
      ATOMS,
    )
    expect(aligned.problems.map(formatProblem)).toEqual([])
    expect(aligned.graph.reactions.get('ab')?.structureChange?.align).toEqual({ a: 'C2', b: 'C1' })
  })

  test('align: skjemaet avviser noe som ikke kan være en atom-id', () => {
    const { problems } = buildFromFiles(reactions(`${HIGHLIGHT}\n    align: { a: c2 }`))
    expect(codes(problems)).toContain('schema')
  })

  test('align: metabolitten må være hovedstoff, og atomet må finnes i tegningen', () => {
    // c er ikke med i reaksjonen, charged er kofaktor, og b har ikke noe atom som heter O9.
    const bad = `${HIGHLIGHT}\n    align: { a: C1, b: O9, c: C1, charged: C1 }`
    const { problems } = buildFromFiles(reactions(bad), TAGS, undefined, ATOMS)
    expect(
      problems
        .filter((p) => p.code.startsWith('align-'))
        .map((p) => `${p.code} ${p.entity} ${p.path}`),
    ).toEqual([
      'align-unknown-atom reaction:ab structureChange.align.b',
      'align-not-participant reaction:ab structureChange.align.c',
      'align-not-participant reaction:ab structureChange.align.charged',
    ])
    expect(problems.find((p) => p.code === 'align-unknown-atom')?.message).toContain('«O9»')
    // Uten registeret over atomer sjekkes bare at stoffet er hovedstoff.
    expect(
      codes(buildFromFiles(reactions(bad)).problems).filter((code) => code.startsWith('align-')),
    ).toEqual(['align-not-participant', 'align-not-participant'])
    // Et hovedstoff uten tegning kan ikke stilles opp etter et atom.
    const noB: StructureAtomIndex = new Map([['a', new Set(['C1'])]])
    const missing = buildFromFiles(
      reactions(`${HIGHLIGHT}\n    align: { a: C1, b: C1 }`),
      TAGS,
      undefined,
      noB,
    )
    const hit = missing.problems.find((p) => p.code === 'align-unknown-atom')
    expect(hit?.message).toContain('structures/b.yaml')
  })

  test('structures på et koenzym må være tegninger som finnes', () => {
    const enzymes = (ids: string) =>
      fixture({
        'content/enzymes/test.yaml': ENZYMES.replace(
          '- id: bc-enzyme\n  name: { nb: bc-ase, en: bc-ase }\n  kind: enzyme',
          `- id: bc-enzyme\n  name: { nb: bc-ase, en: bc-ase }\n  kind: enzyme\n  cofactors:\n    - { name: { nb: ring, en: ring }, role: coenzyme, structures: ${ids} }\n  subunits:\n    - id: e1\n      name: { nb: del, en: part }\n      cofactors:\n        - { name: { nb: ring, en: ring }, role: coenzyme, structures: [ghost] }`,
        ),
      })
    const ok = buildFromFiles(enzymes('[ring, a]'), TAGS, undefined, ATOMS)
    expect(ok.graph.enzymes.get('bc-enzyme')?.cofactors[0].structures).toEqual(['ring', 'a'])
    expect(
      ok.problems
        .filter((p) => p.code === 'cofactor-no-structure')
        .map((p) => `${p.entity} ${p.path}`),
    ).toEqual(['enzyme:bc-enzyme subunits[0].cofactors[0].structures[0]'])
    const bad = buildFromFiles(enzymes('[nothing]'), TAGS, undefined, ATOMS)
    expect(
      bad.problems.filter((p) => p.code === 'cofactor-no-structure').map((p) => p.path),
    ).toEqual(['cofactors[0].structures[0]', 'subunits[0].cofactors[0].structures[0]'])
    expect(bad.problems.find((p) => p.code === 'cofactor-no-structure')?.message).toContain(
      'structures/nothing.yaml',
    )
    // Høyst to former per koenzym, og uten registeret sjekkes ingenting.
    expect(codes(buildFromFiles(enzymes('[ring, a, b]')).problems)).toContain('schema')
    expect(checkCofactorStructures(bad.graph)).toEqual([])
    // Et koenzym uten feltet har ingen tegninger.
    expect(
      base.graph.enzymes.get('ab-enzyme')?.cofactors.every((c) => c.structures.length === 0),
    ).toBe(true)
  })

  test('structure.atom i en layout: atom og atomAt hører sammen, og atomet må finnes', () => {
    const layout = (structure: string) =>
      fixture({ 'layout/down.yaml': LAYOUT_DOWN.replace('b: { label: W }', `b: ${structure}`) })
    const placed = buildFromFiles(
      layout('{ label: W, structure: { atom: C2, atomAt: [-40, 10] } }'),
      TAGS,
      undefined,
      ATOMS,
    )
    expect(placed.problems.map(formatProblem)).toEqual([])
    expect(computeLayout(placed.graph).nodes.get('b')?.structureAtom).toEqual({
      id: 'C2',
      dx: -40,
      dy: 10,
    })
    // Uten feltet har noden ingen atomplassering.
    expect(computeLayout(base.graph).nodes.get('b')?.structureAtom).toBeUndefined()
    for (const half of [
      '{ label: W, structure: { atom: C2 } }',
      '{ label: W, structure: { atomAt: [0, 0] } }',
      '{ label: W, structure: { atom: C2, atomAt: [0, 0], offset: [5, 5] } }',
      '{ label: W, structure: { atom: c2, atomAt: [0, 0] } }',
    ]) {
      expect(codes(buildFromFiles(layout(half)).problems), half).toContain('schema')
    }
    const unknown = buildFromFiles(
      layout('{ label: W, structure: { atom: P9, atomAt: [0, 0] } }'),
      TAGS,
      undefined,
      ATOMS,
    )
    const hits = unknown.problems.filter((p) => p.code === 'layout-structure-atom')
    expect(hits.map((p) => `${p.entity} ${p.path}`)).toEqual(['layout:down nodes.b.structure.atom'])
    expect(hits[0].message).toContain('«P9»')
    // En node for et stoff uten tegning kan ikke plasseres etter et atom.
    const noB: StructureAtomIndex = new Map([['a', new Set(['C1'])]])
    expect(checkLayoutStructureAtoms(placed.graph, noB).map((p) => p.code)).toEqual([
      'layout-structure-atom',
    ])
    expect(checkLayoutStructureAtoms(unknown.graph)).toEqual([])
  })

  test('det ekte innholdet: alle atom-id-ene finnes i de ekte strukturformlene', () => {
    const atoms = structureAtomIndex()
    // Aliaset til koenzym A står i registeret, så `coa` kan brukes der metabolitten heter det.
    expect(atoms.get('coa')).toEqual(atoms.get('coenzyme-a'))
    expect(atoms.get('pyruvate')?.has('C2')).toBe(true)
    const { graph } = loadGraph()
    expect(checkStructureAlign(graph, atoms)).toEqual([])
    expect(checkCofactorStructures(graph, atoms)).toEqual([])
    expect(checkLayoutStructureAtoms(graph, atoms)).toEqual([])
    // Mot et tomt register feiler alt som viser til et atom eller en tegning.
    const empty: StructureAtomIndex = new Map()
    expect(checkStructureAlign(graph, empty).length).toBeGreaterThanOrEqual(10)
    expect(checkCofactorStructures(graph, empty).length).toBeGreaterThanOrEqual(5)
    expect(checkLayoutStructureAtoms(graph, empty).length).toBeGreaterThanOrEqual(3)
  })
})

/* ---------- ruting ---------- */

describe('hash-ruting', () => {
  test('tolker de tre rutene', () => {
    expect(parseHash('#/kart')).toEqual({ view: 'map', reaction: null })
    expect(parseHash('#/r/pfk1')).toEqual({ view: 'map', reaction: 'pfk1' })
    expect(parseHash('#/ark')).toEqual({ view: 'sheet', pathway: null })
    expect(parseHash('#/ark/glycolysis')).toEqual({ view: 'sheet', pathway: 'glycolysis' })
  })

  test('uten adresse åpnes Lyset, og #/lyset/<sted> åpner et sted', () => {
    for (const hash of ['', '#', '#/', '#/lyset', '#/lyset/']) {
      expect(parseHash(hash), hash).toEqual({ view: 'light', place: null })
    }
    expect(parseHash('#/lyset/glycolysis')).toEqual({ view: 'light', place: 'glycolysis' })
    expect(formatRoute({ view: 'light', place: 'glycolysis' })).toBe('#/lyset/glycolysis')
    expect(formatRoute({ view: 'light', place: null })).toBe('#/lyset')
    expect(parseHash('#/lyset/Bad_ID')).toEqual({ view: 'light', place: null, invalid: 'Bad_ID' })
  })

  test('alt annet gir kartet', () => {
    for (const hash of ['#/ukjent', '#/r']) {
      expect(parseHash(hash), hash).toEqual({ view: 'map', reaction: null })
    }
    expect(parseHash('#/r/pfk1?lag=klinikk')).toEqual({ view: 'map', reaction: 'pfk1' })
  })

  test('noe som ikke kan være en id, beholdes så appen kan si fra', () => {
    expect(parseHash('#/r/Bad_ID')).toEqual({ view: 'map', reaction: null, invalid: 'Bad_ID' })
    expect(parseHash('#/r/Ikke%20En%20Id')).toEqual({
      view: 'map',
      reaction: null,
      invalid: 'Ikke En Id',
    })
    expect(parseHash('#/r/%E0%A4%A')).toEqual({
      view: 'map',
      reaction: null,
      invalid: '%E0%A4%A',
    })
    expect(parseHash('#/ark/Nei!')).toEqual({ view: 'sheet', pathway: null, invalid: 'Nei!' })
    // Adressen som skrives tilbake, er den vanlige for visningen.
    expect(formatRoute(parseHash('#/r/Bad_ID'))).toBe('#/kart')
  })

  test('formatering er det motsatte av tolking', () => {
    for (const hash of ['#/kart', '#/r/pfk1', '#/ark', '#/ark/glycolysis']) {
      expect(formatRoute(parseHash(hash))).toBe(hash)
    }
  })
})
