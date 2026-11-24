// Pentosefosfatveien på kartet (moduluke 14): den oksidative fasen som én vannrett linje fra
// glukose-6-fosfat i glykolysen, og den ikke-oksidative fasen som et nettverk av
// karbonbytter (transketolase, transaldolase, transketolase) slik foreleserens figurer viser
// det, med fruktose-6-fosfat og glyseraldehyd-3-fosfat som stiplede kopier av glykolysens
// stasjoner.
//
// De generelle reglene (ingen overlapp, stasjoner i sitt område, tegningene innenfor
// området) står i tests/layout.test.ts og gjelder også her. Testene under er for det som er
// nytt med pentosefosfatveien.
import { render } from 'svelte/server'
import { describe, expect, test } from 'vitest'
import { computeLayout, STRUCTURE } from '../src/derive/layout'
import { pathwaySteps } from '../src/model/graph'
import { loadGraph } from '../src/model/load'
import { formatProblem } from '../src/model/problem'
import { blockLines, carbonLine, stationTexts, subscriptParts } from '../src/map/labels'
import MapStation from '../src/map/MapStation.svelte'
import { buildEdgeViews, buildStationViews, chipRegulations } from '../src/map/view'
import { structureAtomPoint } from '../src/structure/geometry'

const { graph, problems } = loadGraph()
const map = computeLayout(graph)
const edgeViews = buildEdgeViews(graph, map)
const stations = buildStationViews(graph, map)

const OXIDATIVE_PHASE = 'pentose-phosphate-oxidative-phase'
const NON_OXIDATIVE_PHASE = 'pentose-phosphate-non-oxidative-phase'
const WHOLE = 'pentose-phosphate-pathway'

const OXIDATIVE = [
  'glucose-6-phosphate-dehydrogenase',
  'lactonase',
  '6-phosphogluconate-dehydrogenase',
]
const NON_OXIDATIVE = [
  'ribose-5-phosphate-isomerase',
  'ribulose-5-phosphate-epimerase',
  'transketolase-1',
  'transaldolase',
  'transketolase-2',
]
/** De tre reaksjonene som bare flytter karbon mellom sukkere (forelesningen s. 12). */
const SHUFFLES = ['transketolase-1', 'transaldolase', 'transketolase-2']

const edge = (id: string) => {
  const found = map.edges.find((e) => e.reaction === id)
  if (!found) throw new Error(`${id} er ikke tegnet`)
  return found
}
const node = (key: string) => {
  const found = map.nodes.get(key)
  if (!found) throw new Error(`${key} er ikke plassert`)
  return found
}

describe('pentosefosfatveien er tegnet', () => {
  test('innhold og layout er uten feil', () => {
    expect(problems.filter((p) => p.severity === 'error').map(formatProblem)).toEqual([])
  })

  test('de tre veiene er tegnet, og fasene ligger i området til hele veien', () => {
    for (const id of [OXIDATIVE_PHASE, NON_OXIDATIVE_PHASE, WHOLE]) {
      expect(graph.pathways.get(id)?.status, id).toBe('active')
      expect(graph.layout.pathways.has(id), id).toBe(true)
    }
    const zones = graph.layout.world?.zones ?? []
    const whole = zones.find((z) => z.pathway === WHOLE)
    expect(whole?.rect).toEqual([2960, 520, 1800, 700])
    for (const id of [OXIDATIVE_PHASE, NON_OXIDATIVE_PHASE]) {
      expect(zones.find((z) => z.pathway === id)).toMatchObject({
        within: WHOLE,
        rect: whole?.rect,
      })
    }
    // Området er utvidet mot øst inn i den vestre delen av det som var området til
    // fettsyresyntesen. Fettsyresyntesen er tegnet (moduluke 15) i en lavere stripe over
    // mitokondriet, og de to overlapper ikke.
    const fas = zones.find((z) => z.pathway === 'fatty-acid-synthesis')
    expect(fas?.rect).toEqual([4800, 1300, 1340, 540])
  })

  test('hver reaksjon er tegnet én gang, og trinnumrene er foreleserens 1–8', () => {
    // Den oksidative fasen tegner trinn 1–3. De ikke-oksidative trinnene tegnes av hele
    // veien, så de får nummer 4–8, som i foreleserens figur av fasen (s. 12). Den
    // ikke-oksidative fasen fører alle sine trinn opp som delte (`shared`).
    expect(OXIDATIVE.map((id) => [edge(id).pathway, edge(id).number])).toEqual([
      [OXIDATIVE_PHASE, 1],
      [OXIDATIVE_PHASE, 2],
      [OXIDATIVE_PHASE, 3],
    ])
    expect(NON_OXIDATIVE.map((id) => [edge(id).pathway, edge(id).number])).toEqual([
      [WHOLE, 4],
      [WHOLE, 5],
      [WHOLE, 6],
      [WHOLE, 7],
      [WHOLE, 8],
    ])
    expect(graph.layout.pathways.get(NON_OXIDATIVE_PHASE)?.shared).toEqual(NON_OXIDATIVE)
    for (const id of [...OXIDATIVE, ...NON_OXIDATIVE]) {
      expect(
        map.edges.filter((e) => e.reaction === id),
        id,
      ).toHaveLength(1)
    }
  })

  test('«×n» står bare på epimerasen: den oksidative fasen er regnet per glukose-6-fosfat', () => {
    // Totalligningen gjelder tre glukose-6-fosfat (`times: 3` i hele veien), men trinnene i
    // fase 1 tegnes av fasen selv, per glukose-6-fosfat: da står det ingen «×3» der.
    for (const id of OXIDATIVE) expect(edge(id).showTimes, id).toBe(false)
    expect(edge('ribulose-5-phosphate-epimerase')).toMatchObject({ times: 2, showTimes: true })
    for (const id of NON_OXIDATIVE.filter((r) => r !== 'ribulose-5-phosphate-epimerase')) {
      expect(edge(id).showTimes, id).toBe(false)
    }
  })
})

describe('den oksidative fasen: én vannrett linje fra glukose-6-fosfat', () => {
  test('første trinn går fra stasjonen i glykolysen, der stubben sto', () => {
    const g6pd = edge('glucose-6-phosphate-dehydrogenase')
    expect(node('glucose-6-phosphate').owner).toBe('glycolysis')
    expect(g6pd.from).toBe('glucose-6-phosphate')
    expect(g6pd.ghostEnds).toEqual([])
    expect(g6pd.d).toBe('M 1800 880 L 3040 880')
    expect(map.ports.filter((p) => p.from === 'glucose-6-phosphate')).toEqual([])
    expect(map.ports.filter((p) => p.toPathway === WHOLE)).toEqual([])
  })

  test('linjen går over returløpet til glukoneogenesen, klar av det som står der', () => {
    // Returløpet begynner med kopien av fruktose-6-fosfat (y 1120), og navnet på
    // glukoneogenesen står like over (y 1000). Linjen går i y 880, over begge.
    const lane = { x1: 2420, x2: 2880 }
    const inLane = (x: number) => x >= lane.x1 && x <= lane.x2
    const laneGhosts = map.ghosts.filter((g) => g.owner === 'gluconeogenesis' && inLane(g.x))
    expect(laneGhosts.length).toBeGreaterThan(0)
    expect(Math.min(...laneGhosts.map((g) => g.y))).toBe(1120)
    const laneEdges = map.edges.filter(
      (e) => e.pathway === 'gluconeogenesis' && inLane(e.box.x) && inLane(e.box.x + e.box.w),
    )
    for (const e of laneEdges) expect(e.box.y, e.reaction).toBeGreaterThanOrEqual(1120)
    const gngLayout = graph.layout.pathways.get('gluconeogenesis')
    const nameY = (gngLayout?.origin[1] ?? 0) + (gngLayout?.nameAt?.[1] ?? 0)
    expect(nameY - 880).toBeGreaterThanOrEqual(120)
    // Trinnummeret (romben) står mellom returløpet og området til pentosefosfatveien.
    const mid = edge('glucose-6-phosphate-dehydrogenase').mid
    expect(mid.y).toBe(880)
    expect(mid.x).toBeGreaterThan(2700)
    expect(mid.x).toBeLessThan(2960)
  })

  test('stasjonene i fasen står på samme linje, med navnene vekselvis over og under', () => {
    const keys = ['6-phosphogluconolactone', '6-phosphogluconate', 'ribulose-5-phosphate']
    expect(keys.map((k) => [node(k).y, node(k).owner])).toEqual(
      keys.map(() => [880, OXIDATIVE_PHASE]),
    )
    expect(keys.map((k) => node(k).label)).toEqual(['N', 'S', 'N'])
    // Enzymnavnene står over linjen og kofaktorbuene under, så buene med NADPH ligger
    // på samme side gjennom hele fasen.
    for (const id of OXIDATIVE) expect(edge(id).normal, id).toEqual({ x: 0, y: -1 })
  })

  test('G6PD er hastighetsbegrensende og har NADPH og NADP⁺ som reguleringsmerker', () => {
    const view = edgeViews.find((v) => v.reaction.id === 'glucose-6-phosphate-dehydrogenase')
    expect(view?.rateLimiting).toBe(true)
    const reaction = graph.reactions.get('glucose-6-phosphate-dehydrogenase')
    if (!reaction) throw new Error('G6PD')
    const chips = chipRegulations(map, reaction)
    expect(chips.map((r) => [r.by, r.effect])).toEqual([
      ['nadph', 'inhibits'],
      ['nadp', 'activates'],
    ])
    expect(view?.chips.map((c) => [c.by, c.effect])).toEqual([
      ['nadph', 'inhibits'],
      ['nadp', 'activates'],
    ])
  })

  test('kofaktorbuene viser NADP⁺ inn og NADPH ut, og navnene kan velges', () => {
    const view = (id: string) => edgeViews.find((v) => v.reaction.id === id)
    const ids = (parts: readonly { id: string }[] | undefined) => parts?.map((p) => p.id)
    expect(ids(view('glucose-6-phosphate-dehydrogenase')?.inParts)).toEqual(['nadp'])
    expect(ids(view('glucose-6-phosphate-dehydrogenase')?.outParts)).toEqual(['nadph', 'proton'])
    expect(ids(view('6-phosphogluconate-dehydrogenase')?.inParts)).toEqual(['nadp'])
    expect(ids(view('6-phosphogluconate-dehydrogenase')?.outParts)).toEqual([
      'carbon-dioxide',
      'nadph',
    ])
    expect(view('6-phosphogluconate-dehydrogenase')?.arcKind).toBe('redox')
  })
})

describe('den ikke-oksidative fasen: karbonbyttene som i foreleserens figur', () => {
  test('hvert karbonbytte er ett trinn med to stoffer inn og to ut, tegnet som et kryss', () => {
    for (const id of SHUFFLES) {
      const e = edge(id)
      // Hovedsporet og to grener: det andre substratet svinger inn, det andre produktet ut.
      expect(e.branches.map((b) => b.role).sort(), id).toEqual(['product', 'substrate'])
      // Den felles delen (med trinnummeret) ligger midt mellom de to radene.
      expect([...new Set(e.branches.map((b) => b.shared > 0))], id).toEqual([true])
    }
    // Akseptorkjeden ribose-5-fosfat (C₅) → sedoheptulose-7-fosfat (C₇) → erytrose-4-fosfat
    // (C₄) står på én rad, giverne og produktene til glykolysen over og under.
    const row = ['ribose-5-phosphate', 'sedoheptulose-7-phosphate', 'erythrose-4-phosphate']
    expect(row.map((k) => node(k).y)).toEqual([880, 880, 880])
    expect(row.map((k) => node(k).x)).toEqual([4060, 4300, 4540])
  })

  test('karbonregnskapet står under enzymnavnet, regnet ut fra innholdet', () => {
    const lines = SHUFFLES.map((id) => {
      const step = pathwaySteps(graph, WHOLE).find((s) => s.reaction.id === id)
      if (!step) throw new Error(id)
      return blockLines(graph, edge(id), step).lines.at(-1)
    })
    expect(lines).toEqual(['C₅ + C₅ ⇌ C₃ + C₇', 'C₇ + C₃ ⇌ C₄ + C₆', 'C₅ + C₄ ⇌ C₆ + C₃'])
    // Bare de tre karbonbyttene har linjen.
    expect(map.edges.filter((e) => e.carbons).map((e) => e.reaction)).toEqual(SHUFFLES)
    // Summen går opp, som i foreleserens ligning for fasen: 3 × C₅ = 2 × C₆ + C₃.
    const carbons = (id: string) => graph.metabolites.get(id)?.carbons ?? 0
    expect(3 * carbons('ribulose-5-phosphate')).toBe(
      2 * carbons('fructose-6-phosphate') + carbons('glyceraldehyde-3-phosphate'),
    )
  })

  test('carbonLine gir senket skrift, og kartet tegner tallene som egne biter', () => {
    const step = pathwaySteps(graph, WHOLE).find((s) => s.reaction.id === 'transaldolase')
    if (!step) throw new Error('transaldolase')
    expect(carbonLine(graph, step)).toBe('C₇ + C₃ ⇌ C₄ + C₆')
    expect(subscriptParts('C₇ + C₃')).toEqual([
      { text: 'C', sub: false },
      { text: '7', sub: true },
      { text: ' + C', sub: false },
      { text: '3', sub: true },
    ])
    // Et trinn uten tall på et hovedstoff gir ingen linje.
    const g6pd = pathwaySteps(graph, OXIDATIVE_PHASE)[0]
    expect(
      carbonLine(graph, { ...g6pd, products: [{ m: 'nadph', side: 'out', role: 'main', n: 1 }] }),
    ).toBeNull()
  })

  test('fruktose-6-fosfat og glyseraldehyd-3-fosfat går tilbake til glykolysen som kopier', () => {
    // Ingen ny stasjon for glykolysens mellomprodukter: endene i veien er stiplede kopier
    // av glykolysens stasjoner, og et klikk på en kopi går dit.
    for (const key of ['fructose-6-phosphate', 'glyceraldehyde-3-phosphate']) {
      expect(node(key).owner, key).toBe('glycolysis')
    }
    const copies = map.ghosts.filter((g) => g.owner === WHOLE)
    expect(copies.map((g) => g.key).sort()).toEqual([
      'fructose-6-phosphate',
      'fructose-6-phosphate',
      'glyceraldehyde-3-phosphate',
      'glyceraldehyde-3-phosphate',
      'ribose-5-phosphate',
      'xylulose-5-phosphate',
    ])
    // Kopien av ribose-5-fosfat brukes ikke av noe trinn. Den bærer bare stubben «til
    // nukleotidsyntese» (moduluke 16), som ikke får plass fra stasjonen: strukturformelen
    // står rett over den, og sporene og navnene står tett rundt.
    for (const id of ['ribose-5-phosphate-isomerase', 'transketolase-1']) {
      expect(edge(id).nodes, id).toContain('ribose-5-phosphate')
      expect(
        edge(id).ghostEnds.some((k) => k.includes('ribose-5-phosphate')),
        id,
      ).toBe(false)
    }
    for (const id of ['transaldolase', 'transketolase-2']) {
      expect(edge(id).nodes, id).not.toContain('fructose-6-phosphate')
      expect(
        edge(id).ghostEnds.some((k) => k.includes('fructose-6-phosphate')),
        id,
      ).toBe(true)
    }
    for (const id of ['transketolase-1', 'transaldolase', 'transketolase-2']) {
      expect(edge(id).nodes, id).not.toContain('glyceraldehyde-3-phosphate')
    }
    // Den andre xylulose-5-fosfat (foreleserens figur s. 9 har to) er en kopi som bare
    // det andre transketolasetrinnet bruker. Epimerasen går til stasjonen («×2»).
    expect(edge('ribulose-5-phosphate-epimerase').to).toBe('xylulose-5-phosphate')
    expect(edge('transketolase-1').nodes).toContain('xylulose-5-phosphate')
    expect(edge('transketolase-2').nodes).not.toContain('xylulose-5-phosphate')
  })
})

describe('navn og strukturformler', () => {
  test('sukkerne står med forkortelsen i nivået «vei» og med fullt navn lenger inne', () => {
    const shortMid = [
      'ribulose-5-phosphate',
      'ribose-5-phosphate',
      'xylulose-5-phosphate',
      'sedoheptulose-7-phosphate',
      'erythrose-4-phosphate',
    ]
    for (const key of shortMid) {
      const n = node(key)
      const metabolite = graph.metabolites.get(n.metabolite)
      if (!metabolite) throw new Error(key)
      expect(n.short, key).toBe('mid')
      expect(stationTexts(metabolite, n.short, 'mid').name, key).toBe(metabolite.name.abbr)
      expect(stationTexts(metabolite, n.short, 'near').name, key).toBe(metabolite.name.nb)
      expect(stationTexts(metabolite, n.short).abbr, key).toBe(metabolite.name.abbr)
    }
    // Laktonet og 6-fosfoglukonat har ingen forkortelse i innholdet, og står med navnet.
    for (const key of ['6-phosphogluconolactone', '6-phosphogluconate']) {
      expect(node(key).short, key).toBe(false)
    }
  })

  test('stasjonen tegner forkortelsen bare i nivået «vei», og navnet fra «reaksjon»', () => {
    const view = stations.find((s) => s.node.key === 'sedoheptulose-7-phosphate')
    if (!view) throw new Error('S7P')
    expect(view.midName).toBe('S7P')
    const { body } = render(MapStation, { props: { view, selected: false, nameHidden: false } })
    expect(body).toMatch(/class="mk-station-name lod-mid-only"[^>]*>S7P</)
    expect(body).toMatch(/class="mk-station-name lod-near"[^>]*>\s*sedoheptulose-7-fosfat/)
    const hidden = render(MapStation, { props: { view, selected: false, nameHidden: true } }).body
    expect(hidden.match(/mk-hidden-pill/g)).toHaveLength(2)
    // Andre stasjoner er som før: ett navn, ingen egen tekst for nivået «vei».
    const glucose = stations.find((s) => s.node.key === 'glucose')
    expect(glucose?.midName).toBeNull()
  })

  test('nabotegningene står rad for rad, med karbonene som svarer til hverandre i samme høyde', () => {
    // Samme par som i tabellen ALIGN i tests/structures-more.test.ts.
    const pairs: [string, string, string, string][] = [
      ['6-phosphogluconate', 'C3', 'ribulose-5-phosphate', 'C2'],
      ['ribulose-5-phosphate', 'C2', 'ribose-5-phosphate', 'C2'],
      ['ribose-5-phosphate', 'C1', 'sedoheptulose-7-phosphate', 'C3'],
      ['sedoheptulose-7-phosphate', 'C4', 'erythrose-4-phosphate', 'C1'],
    ]
    const atomY = (key: string, atom: string) => {
      const view = stations.find((s) => s.node.key === key)
      if (!view?.structure) throw new Error(`${key} har ingen tegning`)
      const point = structureAtomPoint(view.structure.data, atom, STRUCTURE.bond)
      if (!point) throw new Error(`${key} har ikke ${atom}`)
      return view.structure.origin.y + point.y
    }
    for (const [a, atomA, b, atomB] of pairs) {
      expect(
        Math.abs(atomY(a, atomA) - atomY(b, atomB)),
        `${a} ${atomA} × ${b} ${atomB}`,
      ).toBeLessThan(1)
    }
  })

  test('uthevingen i strukturformlene gjelder stasjonene i veien', () => {
    for (const id of [
      ...OXIDATIVE,
      'ribose-5-phosphate-isomerase',
      'ribulose-5-phosphate-epimerase',
    ]) {
      expect(graph.reactions.get(id)?.structureChange, id).toBeDefined()
    }
    // Hvert trinn med utheving har en tegning i minst én ende på kartet.
    for (const id of OXIDATIVE) {
      const e = edge(id)
      const drawn = e.nodes.filter((key) => stations.some((s) => s.node.key === key && s.structure))
      expect(drawn.length, id).toBeGreaterThan(0)
    }
  })
})

describe('produktene tilbake til glykolysen', () => {
  test('en stubb «til glykolysen» fra hver kopi som er et produkt, og ingen fra mellomproduktet', () => {
    const { graph } = loadGraph()
    const map = computeLayout(graph)
    const own = map.ghosts.filter((g) => g.owner === 'pentose-phosphate-pathway')
    const starts = map.ports
      .filter((p) => p.owner === 'pentose-phosphate-pathway')
      .map((p) => {
        const ghost = own.find((g) => g.x === p.x1 && g.y === p.y1)
        expect(ghost, `${p.from}`).toBeDefined()
        return `${ghost?.key} ${ghost?.index} → ${p.toPathway}`
      })
      .sort()
    // Stubben fra kopien av ribose-5-fosfat går til nukleotidsyntesen (moduluke 16), som er
    // skrevet, men ikke tegnet.
    expect(starts).toEqual([
      'fructose-6-phosphate 1 → glycolysis',
      'fructose-6-phosphate 4 → glycolysis',
      'glyceraldehyde-3-phosphate 0 → glycolysis',
      'ribose-5-phosphate 5 → prpp-synthesis',
    ])
    expect(graph.pathways.get('prpp-synthesis')?.status).toBe('drafted')
  })
})
