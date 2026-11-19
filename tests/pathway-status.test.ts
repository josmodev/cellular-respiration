// Enhetstester for veier som har innhold, men ikke er tegnet på kartet ennå
// (status: drafted), for veiens form (topology), og for det slike veier trenger av
// modellen: trinn som går baklengs, trinn som gjentas, og reaksjoner over en membran.
//
// Fikstur: oppdiktede stoffer a, b, c og d i to rom med en vegg mellom. Ingen ekte
// biokjemi her. Nederst står noen få kontroller av de ekte fellesfilene under content/.
import { describe, expect, test } from 'vitest'
import { pathwayCrossings, pathwayLedger } from '../src/derive/energy'
import { computeLayout } from '../src/derive/layout'
import { computeFar } from '../src/derive/far'
import {
  activePathways,
  hasContent,
  pathwaySteps,
  reactionOnMap,
  reviewCounts,
  sheetPathways,
} from '../src/model/graph'
import { buildFromFiles, classifyFile, loadGraph, type RawFiles } from '../src/model/load'
import { errorsOf, formatProblem, type Problem, warningsOf } from '../src/model/problem'
import { Pathway, PathwayStatus, PathwayTopology, Step } from '../src/model/schema'
import { buildSheet } from '../src/sheet/rows'

/* ---------- fikstur ---------- */

const SOURCES = `
- { id: test-book, kind: textbook, citation: Oppdiktet testbok }
`

const COMPARTMENTS = `
- id: outside
  name: { nb: utsiden, en: outside }
  kind: space
- id: wall
  name: { nb: veggen, en: wall, abbr: VG }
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
- { id: c, name: { nb: c, en: c }, kind: main, carbons: 2 }
- { id: d, name: { nb: d, en: d }, kind: main, carbons: 2 }
- { id: charged, name: { nb: ladet, en: charged }, kind: currency, pairedWith: spent }
- { id: spent, name: { nb: brukt, en: spent }, kind: currency, pairedWith: charged }
- { id: h, name: { nb: h, en: h }, kind: ion }
`

/** Reaksjoner uten enzym (spontane), så fiksturen slipper en enzymfil. */
const REACTIONS = `
- id: ab
  name: { nb: a til b, en: a to b }
  enzyme: null
  compartment: inside
  participants:
    - { m: a, side: in, role: main }
    - { m: charged, side: in, role: co }
    - { m: b, side: out, role: main }
    - { m: spent, side: out, role: co }
  reversible: false
  core: { oneLiner: Første trinn. }
  review: { status: draft }

- id: bc
  name: { nb: b til c, en: b to c }
  enzyme: null
  compartment: inside
  participants:
    - { m: b, side: in, role: main }
    - { m: c, side: out, role: main }
  reversible: true
  core: { oneLiner: Andre trinn. }
  review: { status: draft }

- id: cd
  name: { nb: c til d, en: c to d }
  enzyme: null
  compartment: inside
  participants:
    - { m: c, side: in, role: main }
    - { m: d, side: out, role: main }
  reversible: false
  core: { oneLiner: Tredje trinn. }
  review: { status: draft }

- id: da
  name: { nb: d til a, en: d to a }
  enzyme: null
  compartment: inside
  participants:
    - { m: d, side: in, role: main }
    - { m: a, side: out, role: main }
  reversible: false
  core: { oneLiner: Fjerde trinn som lukker ringen. }
  review: { status: draft }

- id: move-a
  name: { nb: a inn over veggen, en: a across the wall }
  enzyme: null
  compartment: wall
  participants:
    - { m: a, side: in, role: main, at: outside }
    - { m: a, side: out, role: main, at: inside }
  reversible: true
  flags: [transport]
  core: { oneLiner: Flytter a fra utsiden til innsiden. }
  review: { status: draft }

- id: pump
  name: { nb: c til d med pumping, en: c to d with pumping }
  enzyme: null
  compartment: wall
  participants:
    - { m: c, side: in, role: main, at: inside }
    - { m: h, side: in, role: co, n: 1, at: inside }
    - { m: h, side: in, role: co, n: 2, at: inside }
    - { m: d, side: out, role: main, at: inside }
    - { m: h, side: out, role: co, n: 2, at: outside }
  reversible: false
  flags: [proton-pumping]
  core: { oneLiner: Bruker én h og pumper to h ut over veggen. }
  review: { status: draft }
`

const ACTIVE_DOWN = `
- id: down
  name: { nb: nedover, en: downward }
  status: active
  compartments: [inside]
  per: a
  steps:
    - { reaction: ab }
    - { reaction: bc }
  net: { a: -1, c: 1, charged: -1, spent: 1 }
  review: { status: draft }
`

/** En vei som er skrevet, men ikke tegnet: samme stoffer, videre fra c til d. */
const DRAFTED_ONWARD = `
- id: onward
  name: { nb: videre, en: onward }
  status: drafted
  compartments: [inside]
  per: a
  steps:
    - { reaction: ab }
    - { reaction: bc }
    - { reaction: cd }
  net: { a: -1, d: 1, charged: -1, spent: 1 }
  review: { status: draft }
`

const LAYOUT_DOWN = `
pathway: down
origin: [100, 100]
template: { kind: linear, spacing: 160 }
chain: [a, b, c]
`

const WORLD = `
size: [1000, 800]
compartments:
  outside: { rect: [0, 0, 1000, 800] }
  inside: { rect: [100, 0, 800, 800] }
  wall: { rect: [100, 0, 800, 800] }
zones:
  - { pathway: down, rect: [0, 0, 400, 800] }
`

function fixture(pathways: string, overrides: RawFiles = {}): RawFiles {
  return {
    'content/sources.yaml': SOURCES,
    'content/compartments.yaml': COMPARTMENTS,
    'content/metabolites.yaml': METABOLITES,
    'content/reactions/test.yaml': REACTIONS,
    'content/pathways.yaml': ACTIVE_DOWN + pathways,
    'layout/world.yaml': WORLD,
    'layout/down.yaml': LAYOUT_DOWN,
    ...overrides,
  }
}

/** En vei med gitte trinn, som YAML. */
function pathway(
  id: string,
  options: { status?: string; topology?: string; steps: string[]; net: string },
): string {
  const lines = [
    `- id: ${id}`,
    `  name: { nb: ${id}, en: ${id} }`,
    `  status: ${options.status ?? 'drafted'}`,
  ]
  if (options.topology) lines.push(`  topology: ${options.topology}`)
  if (options.steps.length > 0) {
    lines.push('  steps:')
    for (const step of options.steps) lines.push(`    - ${step}`)
  }
  lines.push(`  net: ${options.net}`, '  review: { status: draft }')
  return `\n${lines.join('\n')}\n`
}

const summary = (problems: readonly Problem[]) =>
  problems.map((p) => `${p.severity} ${p.code} ${p.entity}`)

/* ---------- skjema ---------- */

describe('skjema: status, form og merknad på trinn', () => {
  test('status er active, drafted eller planned', () => {
    expect(PathwayStatus.options).toEqual(['active', 'drafted', 'planned'])
    expect(PathwayStatus.safeParse('draft').success).toBe(false)
    expect(PathwayStatus.safeParse('checked').success).toBe(false)
  })

  test('topology er linear, cycle, branched eller spiral, og kan utelates', () => {
    expect(PathwayTopology.options).toEqual(['linear', 'cycle', 'branched', 'spiral'])
    const base = {
      id: 'x',
      name: { nb: 'x', en: 'x' },
      status: 'drafted',
      review: { status: 'draft' },
    }
    const plain = Pathway.safeParse(base)
    expect(plain.success).toBe(true)
    // Utelatt felt blir stående utelatt (reglene leser det som linear).
    expect(plain.success && plain.data.topology).toBeUndefined()
    for (const topology of PathwayTopology.options) {
      expect(Pathway.safeParse({ ...base, topology }).success, topology).toBe(true)
    }
    expect(Pathway.safeParse({ ...base, topology: 'ring' }).success).toBe(false)
    expect(Pathway.safeParse({ ...base, topology: 'membrane-row' }).success).toBe(false)
  })

  test('et trinn kan ha en merknad som bare gjelder i denne veien', () => {
    const step = Step.parse({ reaction: 'bc', dir: 'reverse', note: 'Går baklengs her.' })
    expect(step).toMatchObject({ dir: 'reverse', times: 1, note: 'Går baklengs her.' })
    expect(Step.parse({ reaction: 'bc' }).note).toBeUndefined()
    expect(Step.safeParse({ reaction: 'bc', note: '' }).success).toBe(false)
    expect(Step.safeParse({ reaction: 'bc', times: 0 }).success).toBe(false)
    // Brøk er lov i times (halve runder, støkiometri per enhet).
    expect(Step.parse({ reaction: 'bc', times: 7 }).times).toBe(7)
    expect(Step.parse({ reaction: 'bc', times: 0.5 }).times).toBe(0.5)
  })
})

/* ---------- status: drafted ---------- */

describe('status drafted: innhold uten layout', () => {
  const base = buildFromFiles(fixture(DRAFTED_ONWARD))

  test('en skrevet vei uten layoutfil og uten reservert område gir ingen problemer', () => {
    expect(base.problems.map(formatProblem)).toEqual([])
  })

  test('den samme veien som active gir advarsel om manglende layout', () => {
    const active = buildFromFiles(
      fixture(DRAFTED_ONWARD.replace('status: drafted', 'status: active')),
    )
    expect(errorsOf(active.problems)).toEqual([])
    expect(summary(warningsOf(active.problems))).toEqual(['warning layout-missing pathway:onward'])
  })

  test('den eksisterende aktive veien er uendret av at en skrevet vei kommer til', () => {
    const alone = buildFromFiles(fixture(''))
    expect(alone.problems).toEqual([])
    expect(pathwayLedger(base.graph, 'down')).toEqual(pathwayLedger(alone.graph, 'down'))
    expect(computeLayout(base.graph)).toEqual(computeLayout(alone.graph))
    expect(buildSheet(base.graph, 'down')).toEqual(buildSheet(alone.graph, 'down'))
  })

  test('en skrevet vei må ha trinn, og en planlagt kan ikke ha det', () => {
    const empty = buildFromFiles(fixture(pathway('hollow', { steps: [], net: '{}' })))
    expect(summary(empty.problems)).toEqual(['error active-no-steps pathway:hollow'])
    expect(empty.problems[0].message).toContain('drafted')

    const planned = buildFromFiles(
      fixture(pathway('early', { status: 'planned', steps: ['{ reaction: cd }'], net: '{}' })),
    )
    expect(summary(planned.problems)).toEqual(['error planned-has-steps pathway:early'])
    expect(planned.problems[0].message).toContain('drafted')
  })

  test('referanser kontrolleres som for en aktiv vei', () => {
    const { problems } = buildFromFiles(
      fixture(pathway('lost', { steps: ['{ reaction: finnes-ikke }'], net: '{ zz: 1 }' })),
    )
    expect(problems.map((p) => `${p.code} ${p.path}`)).toEqual([
      'unknown-reference steps[0].reaction',
      'unknown-reference net.zz',
    ])
  })

  test('en irreversibel reaksjon kan ikke kjøres baklengs', () => {
    const { problems } = buildFromFiles(
      fixture(pathway('wrong', { steps: ['{ reaction: cd, dir: reverse }'], net: '{}' })),
    )
    expect(problems.map((p) => p.code)).toContain('reverse-irreversible')
  })

  test('sammenhengen kontrolleres (linear er standard)', () => {
    const { problems } = buildFromFiles(
      fixture(
        pathway('gap', {
          steps: ['{ reaction: ab }', '{ reaction: cd }'],
          net: '{ a: -1, b: 1, c: -1, d: 1, charged: -1, spent: 1 }',
        }),
      ),
    )
    expect(summary(problems)).toEqual(['error continuity pathway:gap'])
    expect(problems[0]).toMatchObject({ path: 'steps[1]' })
    expect(problems[0].message).toContain('trinn 2 («cd»)')
  })

  test('nettoregnskapet kontrolleres mot trinnene', () => {
    const wrong = DRAFTED_ONWARD.replace('d: 1,', 'd: 2,')
    const a = buildFromFiles(fixture(wrong))
    expect(a.problems.map((p) => `${p.code} ${p.path}`)).toEqual(['net-mismatch net.d'])

    // et hovedstoff som ikke går i null, må stå i net
    const missing = DRAFTED_ONWARD.replace('net: { a: -1, d: 1,', 'net: { a: -1,')
    const b = buildFromFiles(fixture(missing))
    expect(b.problems.map((p) => `${p.code} ${p.path}`)).toEqual(['net-mismatch net'])
    expect(b.problems[0].message).toContain('1 d')
  })

  test('en reaksjon i en skrevet vei må ha hovedstoff på begge sider', () => {
    const reactions = REACTIONS.replace(
      '    - { m: d, side: out, role: main }\n  reversible: false\n  core: { oneLiner: Tredje trinn. }',
      '    - { m: d, side: out, role: co }\n  reversible: false\n  core: { oneLiner: Tredje trinn. }',
    )
    expect(reactions).not.toBe(REACTIONS)
    const { problems } = buildFromFiles(
      fixture(DRAFTED_ONWARD.replace('net: { a: -1, d: 1,', 'net: { a: -1, c: 1,'), {
        'content/reactions/test.yaml': reactions,
      }),
    )
    const hit = problems.find((p) => p.code === 'no-main-participant')
    expect(hit).toMatchObject({ severity: 'error', entity: 'reaction:cd' })
    expect(hit?.message).toContain('«onward»')
  })

  test('en skrevet vei med layoutfil har feil status', () => {
    const { problems } = buildFromFiles(
      fixture(DRAFTED_ONWARD, {
        'layout/onward.yaml':
          'pathway: onward\norigin: [500, 100]\ntemplate: { kind: free }\nnodes:\n  d: { at: [0, 0] }',
      }),
    )
    expect(summary(errorsOf(problems))).toEqual(['error drafted-has-layout layout:onward'])
    expect(problems[0].message).toContain('status: active')
  })
})

/* ---------- kart, baneark og tellere ---------- */

describe('status drafted: kart, baneark og tellere', () => {
  const world = WORLD + '  - { pathway: onward, rect: [500, 0, 400, 800] }\n'
  const { graph, problems } = buildFromFiles(
    fixture(DRAFTED_ONWARD + pathway('later', { status: 'planned', steps: [], net: '{}' }), {
      'layout/world.yaml': world,
    }),
  )

  test('fiksturen er gyldig', () => {
    expect(problems.map(formatProblem)).toEqual([])
  })

  test('hjelperne skiller mellom tegnet, skrevet og planlagt', () => {
    expect(activePathways(graph).map((p) => p.id)).toEqual(['down'])
    expect(sheetPathways(graph).map((p) => p.id)).toEqual(['down', 'onward'])
    const content = (id: string) => hasContent(graph.pathways.get(id)!)
    expect([content('down'), content('onward'), content('later')]).toEqual([true, true, false])
    expect(pathwaySteps(graph, 'onward').map((s) => s.reaction.id)).toEqual(['ab', 'bc', 'cd'])
  })

  test('aktive veier står først i veivelgeren, uansett rekkefølge i innholdet', () => {
    const reordered = buildFromFiles({
      ...fixture(''),
      'content/pathways.yaml': DRAFTED_ONWARD + ACTIVE_DOWN,
    })
    expect(reordered.problems).toEqual([])
    expect([...reordered.graph.pathways.keys()]).toEqual(['onward', 'down'])
    expect(sheetPathways(reordered.graph).map((p) => p.id)).toEqual(['down', 'onward'])
  })

  test('kartet tegner ikke den skrevne veien: ingen noder og ingen kanter', () => {
    const map = computeLayout(graph)
    expect(map.skipped).toEqual([])
    expect(map.edges.map((e) => e.reaction).sort()).toEqual(['ab', 'bc'])
    expect([...map.nodes.keys()].sort()).toEqual(['a', 'b', 'c'])
    expect(reactionOnMap(graph, 'ab')).toBe(true)
    expect(reactionOnMap(graph, 'cd')).toBe(false)
    expect(reactionOnMap(graph, 'da')).toBe(false)
    expect(reactionOnMap(graph, 'finnes-ikke')).toBe(false)
  })

  test('i nivået «celle» står den skrevne veien som en planlagt: en antydning, ikke en linje', () => {
    const far = computeFar(graph, computeLayout(graph))
    expect(far.routes.map((r) => [r.pathway, r.status])).toEqual([
      ['down', 'drawn'],
      ['onward', 'planned'],
    ])
    const onward = far.routes.find((r) => r.pathway === 'onward')!
    expect(onward.d).toBe('')
    // Uten undertittel (nettoligning), akkurat som en planlagt vei.
    expect(onward.name?.sub ?? null).toBeNull()
  })

  test('den skrevne veien har baneark, med status og uten kartlenker for egne trinn', () => {
    const sheet = buildSheet(graph, 'onward')!
    expect(sheet.pathwayStatus).toBe('drafted')
    expect(sheet.topology).toBe('linear')
    expect(sheet.rows.map((r) => [r.reactionId, r.onMap])).toEqual([
      ['ab', true],
      ['bc', true],
      ['cd', false],
    ])
    expect(sheet.net.left.map((t) => t.id)).toEqual(['a', 'charged'])
    expect(sheet.net.right.map((t) => t.id)).toEqual(['d', 'spent'])
    expect(buildSheet(graph, 'down')?.pathwayStatus).toBe('active')
    expect(buildSheet(graph, 'down')?.rows.every((r) => r.onMap && !r.reversed)).toBe(true)
  })

  test('kontrolltelleren tar med skrevne veier, men ikke planlagte', () => {
    const counts = reviewCounts(graph)
    expect(counts.byKind.pathway).toEqual({ draft: 2, checked: 0 })
    // 3 kompartmenter + 7 metabolitter + 6 reaksjoner + 2 veier med innhold
    expect(counts.total).toBe(3 + 7 + 6 + 2)
  })
})

/* ---------- form (topology) ---------- */

describe('topology: hvilken sammenhengssjekk som kjøres', () => {
  const RING_STEPS = [
    '{ reaction: ab }',
    '{ reaction: bc }',
    '{ reaction: cd }',
    '{ reaction: da }',
  ]

  test('cycle: en lukket ring er i orden, og mellomproduktene går i null', () => {
    const { graph, problems } = buildFromFiles(
      fixture(
        pathway('ring', {
          topology: 'cycle',
          steps: RING_STEPS,
          net: '{ charged: -1, spent: 1 }',
        }),
      ),
    )
    expect(problems.map(formatProblem)).toEqual([])
    expect(pathwayLedger(graph, 'ring')).toEqual({ charged: -1, spent: 1 })
  })

  test('cycle: en ring som ikke er lukket, gir feil på første trinn', () => {
    const { problems } = buildFromFiles(
      fixture(
        pathway('open-ring', {
          topology: 'cycle',
          steps: RING_STEPS.slice(0, 3),
          net: '{ a: -1, d: 1, charged: -1, spent: 1 }',
        }),
      ),
    )
    expect(summary(problems)).toEqual(['error continuity pathway:open-ring'])
    expect(problems[0]).toMatchObject({ path: 'steps[0]' })
    expect(problems[0].message).toContain('ringen er ikke lukket')
    expect(problems[0].message).toContain('siste trinn («cd»)')
  })

  test('cycle: et brudd midt i ringen meldes på trinnet etter bruddet', () => {
    const { problems } = buildFromFiles(
      fixture(
        pathway('broken-ring', {
          topology: 'cycle',
          steps: ['{ reaction: ab }', '{ reaction: cd }', '{ reaction: da }'],
          net: '{ b: 1, c: -1, charged: -1, spent: 1 }',
        }),
      ),
    )
    expect(problems.map((p) => `${p.code} ${p.path}`)).toEqual(['continuity steps[1]'])
  })

  test('linear: samme åpne rekke er i orden uten krav om lukking', () => {
    const { problems } = buildFromFiles(
      fixture(
        pathway('line', {
          topology: 'linear',
          steps: RING_STEPS.slice(0, 3),
          net: '{ a: -1, d: 1, charged: -1, spent: 1 }',
        }),
      ),
    )
    expect(problems).toEqual([])
  })

  test('branched og spiral: ingen sammenhengssjekk, men nettoregnskapet gjelder', () => {
    for (const topology of ['branched', 'spiral']) {
      const steps = ['{ reaction: ab, times: 3 }', '{ reaction: cd, times: 3 }']
      const ok = buildFromFiles(
        fixture(
          pathway('loose', {
            topology,
            steps,
            net: '{ a: -3, b: 3, c: -3, d: 3, charged: -3, spent: 3 }',
          }),
        ),
      )
      expect(ok.problems.map(formatProblem), topology).toEqual([])

      const wrongNet = buildFromFiles(
        fixture(
          pathway('loose', {
            topology,
            steps,
            net: '{ a: -1, b: 1, c: -1, d: 1, charged: -1, spent: 1 }',
          }),
        ),
      )
      expect(new Set(wrongNet.problems.map((p) => p.code)), topology).toEqual(
        new Set(['net-mismatch']),
      )
    }
  })

  test('uten topology kontrolleres veien som linear', () => {
    const { problems } = buildFromFiles(
      fixture(
        pathway('loose', {
          steps: ['{ reaction: ab, times: 3 }', '{ reaction: cd, times: 3 }'],
          net: '{ a: -3, b: 3, c: -3, d: 3, charged: -3, spent: 3 }',
        }),
      ),
    )
    expect(problems.map((p) => p.code)).toEqual(['continuity'])
  })

  test('aktive veier følger også topology', () => {
    const ring = pathway('ring', {
      status: 'active',
      topology: 'cycle',
      steps: RING_STEPS.slice(0, 3),
      net: '{ a: -1, d: 1, charged: -1, spent: 1 }',
    })
    const { problems } = buildFromFiles(fixture(ring))
    expect(errorsOf(problems).map((p) => p.code)).toEqual(['continuity'])
  })

  test('en ring som gjentas: times ganger opp hele regnskapet', () => {
    const { graph, problems } = buildFromFiles(
      fixture(
        pathway('ring', {
          topology: 'cycle',
          steps: RING_STEPS.map((step) => step.replace(' }', ', times: 7 }')),
          net: '{ charged: -7, spent: 7 }',
        }),
      ),
    )
    expect(problems).toEqual([])
    expect(pathwaySteps(graph, 'ring').every((s) => s.step.times === 7)).toBe(true)
    expect(buildSheet(graph, 'ring')?.topology).toBe('cycle')
    expect(buildSheet(graph, 'ring')?.rows.map((r) => r.times)).toEqual([7, 7, 7, 7])
  })
})

/* ---------- gjenbruk baklengs ---------- */

describe('trinn som gjenbruker en reaksjon baklengs', () => {
  const back = pathway('back', {
    // Anførselstegn rundt merknaden: et komma i { ... } ville ellers startet en ny nøkkel.
    steps: [
      `{ reaction: bc, dir: reverse, note: 'Samme reaksjon som i nedover, men motsatt vei.' }`,
    ],
    net: '{ c: -1, b: 1 }',
  })
  const { graph, problems } = buildFromFiles(fixture(back))

  test('veien er gyldig, og regnskapet er snudd', () => {
    expect(problems.map(formatProblem)).toEqual([])
    expect(pathwayLedger(graph, 'back')).toEqual({ c: -1, b: 1 })
  })

  test('raden i banearket er snudd, merket som baklengs, og har merknaden', () => {
    const [row] = buildSheet(graph, 'back')!.rows
    expect(row.substrates.map((t) => t.id)).toEqual(['c'])
    expect(row.products.map((t) => t.id)).toEqual(['b'])
    expect(row.reversed).toBe(true)
    expect(row.note).toBe('Samme reaksjon som i nedover, men motsatt vei.')
    // Reaksjonen står på kartet, fordi den aktive veien «nedover» bruker den.
    expect(row.onMap).toBe(true)
    // Tekstene på reaksjonen er de samme: de er skrevet for retningen reaksjonen står i.
    expect(row.oneLiner).toBe('Andre trinn.')
  })

  test('rader uten merknad har ikke feltet', () => {
    const rows = buildSheet(graph, 'down')!.rows
    expect(rows.every((r) => !('note' in r))).toBe(true)
  })
})

/* ---------- over en membran ---------- */

describe('reaksjoner over en membran', () => {
  const across = pathway('across', {
    steps: ['{ reaction: move-a }', '{ reaction: ab }', '{ reaction: bc }', '{ reaction: pump }'],
    net: '{ a: -1, d: 1, charged: -1, spent: 1, h: -1 }',
  })
  const { graph, problems } = buildFromFiles(fixture(across))
  const sheet = buildSheet(graph, 'across')!

  test('transport og pumping er gyldig innhold', () => {
    expect(problems.map(formatProblem)).toEqual([])
  })

  test('nettoregnskapet summerer per stoff og ser ikke flyttingen', () => {
    // a flyttes inn og brukes opp. To h pumpes ut, og én brukes i reaksjonen.
    expect(pathwayLedger(graph, 'across')).toEqual({ a: -1, d: 1, charged: -1, spent: 1, h: -1 })
  })

  test('regnskapet per kompartment viser det som netto er flyttet over membranen', () => {
    expect(pathwayCrossings(graph, 'across')).toEqual([
      { id: 'h', compartment: 'inside', amount: -3 },
      { id: 'h', compartment: 'outside', amount: 2 },
    ])
    // a ble hentet utenfra og brukt opp inne: bare ett kompartment står igjen med et
    // beløp, så det er ikke en flytting, bare vanlig forbruk.
    expect(sheet.crossings.map((c) => [c.id, c.at.id, c.amount])).toEqual([
      ['h', 'inside', -3],
      ['h', 'outside', 2],
    ])
    expect(sheet.crossings[1].at.label).toBe('utsiden')
  })

  test('en ren skyttel går i null i nettoligningen, men vises per kompartment', () => {
    const shuttle = buildFromFiles(
      fixture(pathway('shuttle', { steps: ['{ reaction: move-a, times: 2 }'], net: '{}' })),
    )
    expect(shuttle.problems).toEqual([])
    expect(pathwayLedger(shuttle.graph, 'shuttle')).toEqual({})
    expect(pathwayCrossings(shuttle.graph, 'shuttle')).toEqual([
      { id: 'a', compartment: 'outside', amount: -2 },
      { id: 'a', compartment: 'inside', amount: 2 },
    ])
    // Baklengs går stoffet den andre veien.
    const out = buildFromFiles(
      fixture(pathway('shuttle', { steps: ['{ reaction: move-a, dir: reverse }'], net: '{}' })),
    )
    expect(pathwayCrossings(out.graph, 'shuttle')).toEqual([
      { id: 'a', compartment: 'inside', amount: -1 },
      { id: 'a', compartment: 'outside', amount: 1 },
    ])
  })

  test('en vei i ett kompartment har ingen flytting', () => {
    expect(pathwayCrossings(graph, 'down')).toEqual([])
    expect(buildSheet(graph, 'down')?.crossings).toEqual([])
    expect(pathwayCrossings(graph, 'finnes-ikke')).toEqual([])
  })

  test('raden viser kompartmentet for stoffer som oppgir det', () => {
    const move = sheet.rows[0]
    expect(move.flags).toEqual(['transport'])
    expect(move.substrates.map((t) => [t.id, t.at?.id, t.at?.label])).toEqual([
      ['a', 'outside', 'utsiden'],
    ])
    expect(move.products.map((t) => [t.id, t.at?.id])).toEqual([['a', 'inside']])
    // Stoffer uten `at` har ikke feltet, slik at eksisterende rader er uendret.
    expect(sheet.rows[1].substrates.every((t) => !('at' in t))).toBe(true)
  })

  test('samme stoff kan stå flere ganger på én side, i ulike kompartmenter', () => {
    const pump = sheet.rows[3]
    expect(pump.cofactorsIn.map((t) => [t.id, t.n, t.at?.id])).toEqual([
      ['h', 1, 'inside'],
      ['h', 2, 'inside'],
    ])
    expect(pump.cofactorsOut.map((t) => [t.id, t.n, t.at?.id])).toEqual([['h', 2, 'outside']])
  })

  test('en ukjent kompartment-id i `at` er en feil', () => {
    const reactions = REACTIONS.replace('role: main, at: outside', 'role: main, at: nowhere')
    const bad = buildFromFiles(fixture(across, { 'content/reactions/test.yaml': reactions }))
    expect(bad.problems.map((p) => `${p.code} ${p.path}`)).toEqual([
      'unknown-reference participants[0].at',
    ])
  })
})

/* ---------- filplassering ---------- */

describe('innhold i undermapper, én fil per område', () => {
  test('veier, metabolitter og kompartmenter kan ligge i undermapper', () => {
    expect(classifyFile('content/pathways/oxphos.yaml')).toEqual({ type: 'list', kind: 'pathway' })
    expect(classifyFile('content/metabolites/shared-next.yaml')).toEqual({
      type: 'list',
      kind: 'metabolite',
    })
    expect(classifyFile('content/compartments/shared-next.yaml')).toEqual({
      type: 'list',
      kind: 'compartment',
    })
    expect(classifyFile('content/next/oxphos.yaml')).toBeNull()
  })

  const PLANNED = pathway('onward', { status: 'planned', steps: [], net: '{}' })

  test('et område tar over en planlagt vei ved å flytte innføringen til sin egen fil', () => {
    const before = buildFromFiles(fixture(PLANNED))
    expect(before.problems).toEqual([])
    expect(before.graph.pathways.get('onward')?.status).toBe('planned')

    // Innføringen fjernes fra pathways.yaml og skrives i content/pathways/<område>.yaml.
    const after = buildFromFiles(fixture('', { 'content/pathways/area.yaml': DRAFTED_ONWARD }))
    expect(after.problems.map(formatProblem)).toEqual([])
    expect(after.graph.pathways.get('onward')?.status).toBe('drafted')
    expect(after.graph.origins.get('pathway:onward')?.file).toBe('content/pathways/area.yaml')
  })

  test('står veien igjen begge steder, er det en duplikat-id', () => {
    const both = buildFromFiles(fixture(PLANNED, { 'content/pathways/area.yaml': DRAFTED_ONWARD }))
    const duplicates = both.problems.filter((p) => p.code === 'duplicate-id')
    expect(duplicates).toHaveLength(1)
    expect(duplicates[0]).toMatchObject({ entity: 'pathway:onward', path: 'id' })
  })

  test('en metabolitt som defineres i to filer, er en duplikat-id', () => {
    const { problems } = buildFromFiles(
      fixture('', {
        'content/metabolites/area.yaml': '- { id: a, name: { nb: a, en: a }, kind: main }',
      }),
    )
    expect(problems.map((p) => `${p.code} ${p.entity} ${p.file}`)).toEqual([
      'duplicate-id metabolite:a content/metabolites/area.yaml',
    ])
  })
})

/* ---------- de ekte fellesfilene ---------- */

describe('content/: fellesfilene for de neste veiene', () => {
  const { graph, data } = loadGraph()
  const SHARED_FILE = 'content/metabolites/shared-next.yaml'
  const sharedIds = data.origins
    .filter((o) => o.kind === 'metabolite' && o.file === SHARED_FILE)
    .map((o) => o.id)

  test('alle de avtalte felles metabolittene finnes', () => {
    const wanted = [
      'acetyl-coa',
      'coa',
      'oxaloacetate',
      'malate',
      'aspartate',
      'glutamate',
      'alpha-ketoglutarate',
      'succinate',
      'fumarate',
      'fad',
      'fadh2',
      'gtp',
      'gdp',
      'carbon-dioxide',
      'ppi',
      'camp',
      'calcium',
      'udp-glucose',
      'utp',
      'udp',
      'glycerol-3-phosphate',
      'glycerol',
      'coenzyme-q',
      'ubiquinol',
      'cytochrome-c-oxidized',
      'cytochrome-c-reduced',
      'oxygen',
      'adrenaline',
      'protein-kinase-a',
    ]
    // Sjekker at id-ene finnes, ikke hvilken fil de står i: noen av dem defineres også
    // av arbeidet med PDH og sitronsyresyklusen, og da skal den ene siden slettes.
    expect(wanted.filter((id) => !graph.metabolites.has(id))).toEqual([])
    expect(sharedIds.length).toBeGreaterThan(0)
    // De som fantes fra før, er ikke definert på nytt.
    for (const id of ['amp', 'atp', 'adp', 'nad', 'nadh', 'pi', 'proton', 'water']) {
      expect(graph.origins.get(`metabolite:${id}`)?.file, id).toBe('content/metabolites.yaml')
    }
  })

  test('alt i fellesfilen er utkast og har kilde', () => {
    for (const id of sharedIds) {
      const metabolite = graph.metabolites.get(id)!
      expect(metabolite.review.status, id).toBe('draft')
      expect(metabolite.review.sources.length, id).toBeGreaterThan(0)
      for (const ref of metabolite.review.sources) {
        expect(graph.sources.get(ref.source)?.kind, id).toBe('lecture')
        expect(ref.loc, id).toMatch(/^s\. \d/)
      }
    }
  })

  test('redoksparene og GTP/GDP er konserverte par, UTP og UDP er det ikke', () => {
    const pair = (id: string) => graph.metabolites.get(id)?.pairedWith
    expect(pair('fad')).toBe('fadh2')
    expect(pair('fadh2')).toBe('fad')
    expect(pair('gtp')).toBe('gdp')
    expect(pair('coenzyme-q')).toBe('ubiquinol')
    expect(pair('cytochrome-c-oxidized')).toBe('cytochrome-c-reduced')
    expect(pair('utp')).toBeUndefined()
    expect(pair('udp')).toBeUndefined()
    expect(pair('acetyl-coa')).toBeUndefined()
    expect(pair('coa')).toBeUndefined()
  })

  test('slag og merker stemmer med det områdene bygger på', () => {
    const kind = (id: string) => graph.metabolites.get(id)?.kind
    expect(kind('adrenaline')).toBe('signal')
    expect(kind('protein-kinase-a')).toBe('signal')
    expect(kind('camp')).toBe('regulator-only')
    expect(kind('calcium')).toBe('ion')
    expect(kind('coenzyme-q')).toBe('electron-carrier')
    // Glyserol-3-fosfat er et annet stoff enn dihydroksyacetonfosfat og glyseraldehyd-3-fosfat.
    expect(graph.metabolites.get('glycerol-3-phosphate')?.name.abbr).toBeUndefined()
    expect(graph.metabolites.get('glyceraldehyde-3-phosphate')?.name.abbr).toBe('G3P')
    expect(graph.metabolites.has('dihydroxyacetone-phosphate')).toBe(true)
  })

  test('de fire forelesningene fra moduluke 14 finnes som kilder', () => {
    for (const id of [
      'lecture-electron-transport-chain',
      'lecture-gluconeogenesis',
      'lecture-glycogen-metabolism',
      'lecture-beta-oxidation-ketogenesis',
    ]) {
      const source = graph.sources.get(id)
      expect(source?.kind, id).toBe('lecture')
      expect(source?.citation, id).toContain('moduluke 14')
      expect(source?.short, id).toMatch(/, moduluke 14$/)
    }
  })

  test('ER finnes som kompartment', () => {
    expect(graph.compartments.get('er-lumen')).toMatchObject({ kind: 'space', organelle: 'er' })
    expect(graph.compartments.get('er-membrane')?.separates).toEqual(['cytosol', 'er-lumen'])
  })

  test('veiene områdene skal ta over, finnes fra før med disse id-ene', () => {
    for (const id of ['oxphos', 'gluconeogenesis', 'beta-oxidation']) {
      expect(graph.pathways.has(id), id).toBe(true)
    }
    // Glykogen: området til den planlagte samleveien glycogen-metabolism er tatt over av
    // de fire veiene som er tegnet (glykogensyntesen, glykogenolysen, avgreningen og
    // glykogenolysen i lever), og samleveien er tatt ut.
    expect(graph.pathways.has('glycogen-metabolism')).toBe(false)
    expect(graph.pathways.get('glycogenolysis')?.status).toBe('active')
  })
})
