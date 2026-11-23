// Lipidene på kartet (moduluke 15): fettsyresyntesen i cytosol over mitokondriet, med sitrat ut
// av matriks gjennom en bærer i den indre membranen, syntesen av triacylglyserol og
// glyserofosfolipidene på to rette cisterner av glatt ER vest for glykolysen, og lipolysen
// under dem. Lipidsyntesen fra glyserol har ingen egne streker: alle trinnene er tegnet av
// andre veier. Kolesterolsyntesen er en serpentin i tre rader i cytosol over fettsyresyntesen,
// og forestringen og første trinn til gallesyrene går ut fra kolesterol.
//
// De generelle reglene (ingen overlapp, stasjoner i sitt område, hver reaksjon tegnet én gang)
// står i tests/layout.test.ts og gjelder også her. Testene under er for det som er nytt.
import { describe, expect, test } from 'vitest'
import { cellArtFor, nearestOn } from '../src/cell/build'
import { computeFar } from '../src/derive/far'
import { computeLayout, ghostViewKey, type PlacedEdge } from '../src/derive/layout'
import { buildEdgeViews, uniqueChips } from '../src/map/view'
import type { Regulation } from '../src/model/schema'
import { pathwaySteps } from '../src/model/graph'
import { buildFromFiles, loadGraph, type RawFiles } from '../src/model/load'
import { formatProblem } from '../src/model/problem'

const { graph, problems } = loadGraph()
const map = computeLayout(graph)
const views = buildEdgeViews(graph, map)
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
const ghostsOf = (owner: string) => map.ghosts.filter((g) => g.owner === owner)

const DRAWN = [
  'lipid-synthesis',
  'lipid-synthesis-from-glycerol',
  'lipolysis',
  'glycerophospholipid-synthesis',
  'fatty-acid-synthesis',
  'cholesterol-synthesis',
  'cholesterol-esterification',
  'bile-acid-synthesis',
]
const CHOLESTEROL = [
  'acetoacetyl-coa-thiolase-cytosolic',
  'hmg-coa-synthase-cytosolic',
  'hmg-coa-reductase',
  'mevalonate-kinases',
  'pyrophosphomevalonate-decarboxylase',
  'isopentenyl-pyrophosphate-isomerase',
  'prenyltransferase-geranyl',
  'prenyltransferase-farnesyl',
  'squalene-synthase',
  'squalene-monooxygenase',
  'lanosterol-to-cholesterol',
]
const TAG = [
  'glycerol-3-phosphate-acyltransferase',
  'lysophosphatidic-acid-acyltransferase',
  'phosphatidic-acid-phosphatase',
  'diacylglycerol-acyltransferase',
]
const PL = [
  'cdp-diacylglycerol-synthase',
  'phosphatidylserine-synthase',
  'phosphatidylserine-decarboxylase',
  'phosphatidylethanolamine-n-methyltransferase',
]
const LIPASES = [
  'adipose-triglyceride-lipase',
  'hormone-sensitive-lipase',
  'monoacylglycerol-lipase',
]
const FAS = [
  'citrate-export',
  'atp-citrate-lyase',
  'acetyl-coa-carboxylase',
  'fatty-acid-synthase-priming',
  'fatty-acid-synthase-elongation',
  'fatty-acid-synthase-release',
]

describe('lipidene på kartet', () => {
  test('innholdet og layouten er uten feil, og de åtte veiene er tegnet', () => {
    expect(problems.map(formatProblem)).toEqual([])
    for (const id of DRAWN) {
      expect(graph.pathways.get(id)?.status, id).toBe('active')
      expect(graph.layout.pathways.has(id), id).toBe(true)
    }
    // Opptaket av kolesterol fra kosten skjer i tarmcellen og tegnes ikke i levercellen.
    expect(graph.pathways.get('dietary-cholesterol-uptake')?.status).toBe('drafted')
    expect(graph.layout.pathways.has('dietary-cholesterol-uptake')).toBe(false)
  })

  test('hver vei tegner sine egne trinn, og de lånte står der de var fra før', () => {
    for (const id of TAG) expect(edge(id).pathway, id).toBe('lipid-synthesis')
    for (const id of PL) expect(edge(id).pathway, id).toBe('glycerophospholipid-synthesis')
    for (const id of LIPASES) expect(edge(id).pathway, id).toBe('lipolysis')
    for (const id of FAS) expect(edge(id).pathway, id).toBe('fatty-acid-synthesis')
    for (const id of CHOLESTEROL) expect(edge(id).pathway, id).toBe('cholesterol-synthesis')
    expect(edge('acat').pathway).toBe('cholesterol-esterification')
    expect(edge('cholesterol-7-alpha-hydroxylase').pathway).toBe('bile-acid-synthesis')
    // Glyserol-3-fosfat-dehydrogenase (skyttelen), aktiveringen av fettsyrene og
    // glyserolkinase (glukoneogenese fra glyserol) er tegnet av veiene som hadde dem.
    expect(edge('glycerol-3-phosphate-dehydrogenase-cytosolic').pathway).toBe(
      'glycerol-3-phosphate-shuttle',
    )
    expect(edge('acyl-coa-synthetase').pathway).toBe('fatty-acid-activation')
    expect(edge('glycerol-kinase').pathway).toBe('gluconeogenesis-from-glycerol')
    expect(map.pendants.some((p) => p.pathway === 'lipid-synthesis')).toBe(false)
    // Lipidsyntesen fra glyserol har ingen egne streker, men alle trinnene er tegnet.
    expect(map.edges.filter((e) => e.pathway === 'lipid-synthesis-from-glycerol')).toEqual([])
    for (const { reaction } of pathwaySteps(graph, 'lipid-synthesis-from-glycerol')) {
      const drawn =
        map.edges.some((e) => e.reaction === reaction.id) ||
        map.pendants.some((p) => p.reaction === reaction.id)
      expect(drawn, reaction.id).toBe(true)
    }
  })

  describe('fettsyresyntesen', () => {
    test('sitrat går fra ringen rett nord ut av mitokondriet, gjennom en bærer i den indre membranen', () => {
      const exp = edge('citrate-export')
      expect([exp.from, exp.to]).toEqual(['citrate', 'citrate@cytosol'])
      expect(node('citrate').owner).toBe('tca-cycle')
      expect(exp.protein?.glyph).toBe('carrier')
      expect(exp.protein?.membrane).toBe('imm')
      // Den loddrette delen krysser begge membranene midt i luken mellom kompleks IV og
      // fosfattranslokasen.
      const top = node('citrate@cytosol')
      const iv = edge('complex-iv').protein
      const pi = edge('phosphate-translocase').protein
      if (!iv || !pi || !exp.protein) throw new Error('membranproteinene mangler')
      expect(exp.protein.x).toBe(top.x)
      expect(exp.protein.x).toBeGreaterThan(iv.x)
      expect(exp.protein.x).toBeLessThan(pi.x)
      // Stubben «til fettsyresyntese» ved sitrat er borte.
      expect(map.ports.some((p) => p.toPathway === 'fatty-acid-synthesis')).toBe(false)
      // Reversibel i innholdet: hoder i begge ender. Hodet ved sitrat i ringen gjør ikke
      // hodene der trangere (crowd: false).
      const v = views.find((x) => x.reaction.id === 'citrate-export')
      expect(v?.heads.some((h) => h.kind !== 'forward')).toBe(true)
      expect(exp.crowds).toBe(false)
    })

    test('ATP-sitratlyase gir acetyl-CoA i cytosol, og oksaloacetat er en kopi', () => {
      const acl = edge('atp-citrate-lyase')
      expect([acl.from, acl.to]).toEqual(['citrate@cytosol', 'acetyl-coa@cytosol'])
      const oaa = ghostsOf('fatty-acid-synthesis').find((g) => g.key === 'oxaloacetate@cytosol')
      if (!oaa) throw new Error('kopien av oksaloacetat mangler')
      expect(acl.ghostEnds).toContain(ghostViewKey(oaa))
      // Acetyl-CoA i cytosol er en annen stasjon enn acetyl-CoA i matriks.
      expect(node('acetyl-coa@cytosol').compartment).toBe('cytosol')
      expect(node('acetyl-coa').owner).not.toBe('fatty-acid-synthesis')
    })

    test('raden går acetyl-CoA → malonyl-CoA → acyl-ACP → palmitat, og runden kommer inn fra en kopi', () => {
      const acc = edge('acetyl-coa-carboxylase')
      const elongation = edge('fatty-acid-synthase-elongation')
      const release = edge('fatty-acid-synthase-release')
      expect([acc.from, acc.to]).toEqual(['acetyl-coa@cytosol', 'malonyl-coa'])
      expect([elongation.from, elongation.to]).toEqual(['malonyl-coa', 'acyl-acp'])
      expect([release.from, release.to]).toEqual(['acyl-acp', 'palmitate'])
      const row = ['acetyl-coa@cytosol', 'malonyl-coa', 'acyl-acp', 'palmitate'].map(node)
      for (const n of row) expect(n.y, n.key).toBe(row[0].y)
      for (let i = 1; i < row.length; i++) expect(row[i].x).toBeGreaterThan(row[i - 1].x)
      // Acyl-ACP står to steder som kopi: der lastingen ender, og der forlengelsen begynner.
      const copies = ghostsOf('fatty-acid-synthesis').filter((g) => g.key === 'acyl-acp')
      expect(copies).toHaveLength(2)
      const priming = edge('fatty-acid-synthase-priming')
      expect(priming.from).toBe('acetyl-coa@cytosol')
      expect(priming.ghostEnds).toHaveLength(1)
      // Forlengelsen (fromCopy): malonyl-CoA er hovedsporet, og kopien løper inn som gren.
      expect(elongation.ghostEnds).toHaveLength(1)
      expect(priming.ghostEnds[0]).not.toBe(elongation.ghostEnds[0])
      expect(elongation.branches.map((b) => b.role)).toEqual(['substrate'])
      expect(elongation.showTimes).toBe(true)
      expect(elongation.times).toBe(7)
      // Kopien der runden begynner, står klar av enden på etappen «ATP ut» (atp@cytosol i
      // layout/world.yaml), der markøren i reisene står på steget med ADP/ATP-translokasen.
      const goal = graph.layout.world?.landmarks['atp@cytosol']?.at
      if (!goal) throw new Error('atp@cytosol mangler i layout/world.yaml')
      const round = copies.find((g) => g.steps?.includes('fatty-acid-synthase-elongation'))
      if (!round) throw new Error('kopien for forlengelsen mangler')
      expect(Math.hypot(round.x - goal[0], round.y - goal[1])).toBeGreaterThanOrEqual(60)
      expect(round.label).not.toBe('S')
      // Palmitat går videre til lipidsyntesen.
      const out = map.ports.find((p) => p.from === 'palmitate')
      expect(out?.toPathway).toBe('lipid-synthesis')
      expect(out?.dir).toBe('out')
    })

    test('insulin har ett merke ved acetyl-CoA-karboksylase, men begge innføringene står i innholdet', () => {
      const acc = graph.reactions.get('acetyl-coa-carboxylase')
      if (!acc) throw new Error('acetyl-CoA-karboksylase mangler')
      const insulin = acc.regulation.filter((r) => r.by === 'insulin')
      expect(insulin.map((r) => [r.effect, r.mechanism])).toEqual([
        ['activates', 'covalent'],
        ['activates', 'induction'],
      ])
      const v = views.find((x) => x.reaction.id === 'acetyl-coa-carboxylase')
      expect(v?.chips.filter((c) => c.by === 'insulin')).toHaveLength(1)
      expect(v?.chips.map((c) => [c.by, c.effect])).toEqual([
        ['citrate', 'activates'],
        ['fatty-acyl-coa', 'inhibits'],
        ['insulin', 'activates'],
      ])
    })
  })

  test('ingen trinn på kartet har to merker med samme regulator og fortegn', () => {
    for (const v of views) {
      const keys = v.chips.map((c) => `${c.by}|${c.effect}|${c.label}`)
      expect(new Set(keys).size, v.reaction.id).toBe(keys.length)
    }
  })

  describe('uniqueChips', () => {
    const reg = (r: Partial<Regulation>): Regulation =>
      ({ by: 'x', effect: 'activates', mechanism: 'allosteric', note: '', ...r }) as Regulation

    test('samme regulator og fortegn gir ett merke, på plassen til den første', () => {
      const out = uniqueChips([
        reg({ by: 'a' }),
        reg({ by: 'insulin', mechanism: 'covalent' }),
        reg({ by: 'b', effect: 'inhibits' }),
        reg({ by: 'insulin', mechanism: 'induction' }),
      ])
      expect(out.map((r) => [r.by, r.mechanism])).toEqual([
        ['a', 'allosteric'],
        ['insulin', 'covalent'],
        ['b', 'allosteric'],
      ])
    })

    test('ulikt fortegn eller ulikt vev gir egne merker', () => {
      const out = uniqueChips([
        reg({ by: 'amp' }),
        reg({ by: 'amp', effect: 'inhibits' }),
        reg({ by: 'amp', tissues: ['muscle'] as Regulation['tissues'] }),
      ])
      expect(out).toHaveLength(3)
    })

    test('en direkte innføring vinner over en indirekte (heltrukket ramme)', () => {
      const out = uniqueChips([
        reg({ by: 'a', mechanism: 'indirect' }),
        reg({ by: 'a', mechanism: 'covalent' }),
      ])
      expect(out.map((r) => r.mechanism)).toEqual(['covalent'])
    })
  })

  describe('kolesterolsyntesen', () => {
    test('første trinn går fra acetyl-CoA i cytosol og krysser ikke lastingen i fettsyresyntasen', () => {
      const thiolase = edge('acetoacetyl-coa-thiolase-cytosolic')
      expect([thiolase.from, thiolase.to]).toEqual([
        'acetyl-coa@cytosol',
        'acetoacetyl-coa@cytosol',
      ])
      expect(node('acetyl-coa@cytosol').owner).toBe('fatty-acid-synthesis')
      // Lastingen går rett opp fra stasjonen og forlengelsen østover langs raden. Tiolasen går
      // ut mellom dem: hvert punkt på sporet ligger øst for lastingen og over raden.
      const start = node('acetyl-coa@cytosol')
      const file = graph.layout.pathways.get('cholesterol-synthesis')
      if (!file) throw new Error('layout/cholesterol-synthesis.yaml mangler')
      const [ox, oy] = file.origin
      const via = file.edges['acetoacetyl-coa-thiolase-cytosolic']?.via ?? []
      expect(via.length).toBeGreaterThan(0)
      const points = [
        ...via.map(([x, y]) => ({ x: ox + x, y: oy + y })),
        { x: node(thiolase.to).x, y: node(thiolase.to).y },
      ]
      for (const p of points) {
        expect(p.x).toBeGreaterThan(start.x)
        expect(p.y).toBeLessThan(start.y)
      }
      const priming = edge('fatty-acid-synthase-priming')
      expect(priming.from).toBe('acetyl-coa@cytosol')
    })

    test('serpentinen: tre rader, vekselvis østover, vestover og østover', () => {
      const row = (ids: string[]) => ids.map(edge)
      const r1 = row(CHOLESTEROL.slice(1, 4))
      const r2 = row(CHOLESTEROL.slice(5, 8))
      const r3 = row(CHOLESTEROL.slice(9, 11))
      const y = (es: PlacedEdge[]) => new Set(es.flatMap((e) => [node(e.from).y, node(e.to).y]))
      for (const r of [r1, r2, r3]) expect(y(r).size).toBe(1)
      for (const e of r1) expect(node(e.to).x).toBeGreaterThan(node(e.from).x)
      for (const e of r2) expect(node(e.to).x).toBeLessThan(node(e.from).x)
      for (const e of r3) expect(node(e.to).x).toBeGreaterThan(node(e.from).x)
      expect([...y(r3)][0]).toBeLessThan([...y(r2)][0])
      expect([...y(r2)][0]).toBeLessThan([...y(r1)][0])
      // Svingene er loddrette: dekarboksylasen opp til IPP, skvalensyntasen opp til skvalen.
      for (const id of ['pyrophosphomevalonate-decarboxylase', 'squalene-synthase']) {
        const e = edge(id)
        expect(node(e.from).x, id).toBe(node(e.to).x)
        expect(node(e.to).y, id).toBeLessThan(node(e.from).y)
      }
      // Hele serpentinen står over fettsyresyntesen.
      const fasRow = node('malonyl-coa').y
      for (const id of CHOLESTEROL.slice(1)) expect(node(edge(id).from).y).toBeLessThan(fasRow)
    })

    test('HMG-CoA og acetoacetyl-CoA i cytosol er andre stasjoner enn de i ketogenesen', () => {
      for (const key of ['hmg-coa@cytosol', 'acetoacetyl-coa@cytosol']) {
        expect(node(key).compartment, key).toBe('cytosol')
        expect(node(key).owner, key).toBe('cholesterol-synthesis')
      }
      for (const key of ['hmg-coa', 'acetoacetyl-coa']) {
        expect(node(key).owner, key).toBe('ketogenesis')
        expect(node(key).y, key).toBeGreaterThan(node('hmg-coa@cytosol').y + 1000)
      }
    })

    test('ER-trinnene er vanlige piler: det er ikke tegnet ER i nordøst', () => {
      for (const id of [...CHOLESTEROL, 'acat', 'cholesterol-7-alpha-hydroxylase']) {
        expect(edge(id).protein, id).toBeUndefined()
      }
      // Reaksjonene står likevel med kompartmentet sitt (panelet viser det).
      expect(graph.reactions.get('hmg-coa-reductase')?.compartment).toBe('er-membrane')
    })

    test('forestringen og gallesyrene går ut fra kolesterol', () => {
      expect([edge('acat').from, edge('acat').to]).toEqual(['cholesterol', 'cholesteryl-ester'])
      const bile = edge('cholesterol-7-alpha-hydroxylase')
      expect([bile.from, bile.to]).toEqual(['cholesterol', '7-alpha-hydroxycholesterol'])
      expect(node('cholesterol').owner).toBe('cholesterol-synthesis')
      // Ingen stubb peker på en tegnet vei fra samme stasjon (layout-ring.test.ts), og
      // opptaket fra kosten har ingen stubb: det skjer i tarmcellen.
      expect(map.ports.some((p) => p.owner === 'bile-acid-synthesis')).toBe(false)
      expect(map.ports.some((p) => p.toPathway === 'dietary-cholesterol-uptake')).toBe(false)
    })

    test('et merke øst for 7α-hydroksykolesterol sier at veien går videre til gallesyrene', () => {
      // Gallesyresyntesen har bare første trinn. Uten merket så det ut som om veien endte i
      // 7α-hydroksykolesterol (gjennomgangen av jobb 3).
      const art = cellArtFor(graph)?.art
      const mark = art?.labels.find((l) => l.kind === 'callout' && l.text.includes('gallesyre'))
      if (!mark) throw new Error('merket for gallesyrene mangler')
      expect(mark.lod).toBe('mid')
      const end = node('7-alpha-hydroxycholesterol')
      expect(mark.x).toBeGreaterThan(end.x)
      expect(Math.abs(mark.y - end.y)).toBeLessThan(100)
    })

    test('tiolasen går ut på skrå fra acetyl-CoA, ikke langs lastingen', () => {
      // Første del av sporet går omtrent 45° mot nordøst, så tiolasen og «×6» ikke ligger
      // langs lastingen (rett opp) de første pikslene (gjennomgangen av jobb 3).
      const file = graph.layout.pathways.get('cholesterol-synthesis')
      if (!file) throw new Error('layout/cholesterol-synthesis.yaml mangler')
      const [ox, oy] = file.origin
      const first = file.edges['acetoacetyl-coa-thiolase-cytosolic']?.via?.[0]
      if (!first) throw new Error('tiolasen mangler knekkpunkt')
      const start = node('acetyl-coa@cytosol')
      const dx = ox + first[0] - start.x
      const dy = start.y - (oy + first[1])
      expect(dx / dy).toBeGreaterThan(0.75)
    })
  })

  describe('glatt ER', () => {
    const art = cellArtFor(graph)?.art
    const cell = graph.layout.cell
    test('ER-membranen er et tegnet kompartment, og stasjonene står på den', () => {
      if (!art || !cell) throw new Error('celletegningen mangler')
      expect(cell.compartments['er-membrane']).toBe('er')
      expect(graph.layout.world?.compartments['er-membrane']?.rect).toBeDefined()
      const keys = [...map.nodes.keys()].filter((k) => k.endsWith('@er-membrane'))
      expect(keys.sort()).toEqual([
        'cdp-diacylglycerol@er-membrane',
        'diacylglycerol@er-membrane',
        'lysophosphatidic-acid@er-membrane',
        'phosphatidic-acid@er-membrane',
        'phosphatidylcholine@er-membrane',
        'phosphatidylethanolamine@er-membrane',
        'phosphatidylserine@er-membrane',
        'triacylglycerol@er-membrane',
      ])
      for (const key of keys) {
        const n = node(key)
        const hit = nearestOn(art, 'er', [n.x, n.y])
        const d = hit ? Math.hypot(hit.p[0] - n.x, hit.p[1] - n.y) : Infinity
        expect(d, key).toBeLessThanOrEqual(cell.membrane.thickness / 2)
      }
    })

    test('triacylglyserol på den nedre cisternen, fosfolipidene på den øvre, og fosfatidat er forgreningen', () => {
      const tag = TAG.slice(1).map(edge)
      const row = new Set(tag.flatMap((e) => [node(e.from).y, node(e.to).y]))
      expect(row.size).toBe(1)
      // CDP-diacylglyserol står på den runde enden av cisternen, de tre andre på underkanten.
      const pl = PL.slice(1).map(edge)
      const upper = new Set(pl.map((e) => node(e.to).y))
      expect(upper.size).toBe(1)
      expect(node('cdp-diacylglycerol@er-membrane').y).toBeLessThan([...upper][0])
      expect([...upper][0]).toBeLessThan([...row][0])
      // Fosfatidat: lysofosfatidat-acyltransferase inn, fosfatase og CDP-diacylglyserolsyntase ut.
      expect(edge('lysophosphatidic-acid-acyltransferase').to).toBe('phosphatidic-acid@er-membrane')
      expect(edge('phosphatidic-acid-phosphatase').from).toBe('phosphatidic-acid@er-membrane')
      expect(edge('cdp-diacylglycerol-synthase').from).toBe('phosphatidic-acid@er-membrane')
      // Sporene buer ut i cytosol, så navnene og buene står på cytosolsiden: fargen bak dem
      // er cytosol, ikke membranen.
      for (const id of [...TAG, ...PL]) {
        const v = views.find((x) => x.reaction.id === id)
        expect(v?.onMembrane, id).toBe(false)
        expect(v?.halo, id).toContain('--compartment-cytosol')
      }
      // De to øverste stasjonene i hver rad buer ut mot korridoren mellom cisternene.
      for (const e of tag) expect(e.mid.y, e.reaction).toBeLessThan([...row][0])
      for (const e of pl) expect(e.mid.y, e.reaction).toBeGreaterThan([...upper][0])
    })

    test('glyserol-3-fosfat kommer fra DHAP i glykolysen som en prikket strek, der stubben sto', () => {
      const link = map.links.find(
        (l) =>
          l.owner === 'lipid-synthesis' &&
          l.reaction === 'glycerol-3-phosphate-dehydrogenase-cytosolic',
      )
      expect(link).toBeDefined()
      const dhap = node('dihydroxyacetone-phosphate')
      expect([link?.x1, link?.y1]).toEqual([dhap.x, dhap.y])
      const g3p = ghostsOf('lipid-synthesis').find((g) => g.key === 'glycerol-3-phosphate')
      expect([link?.x2, link?.y2]).toEqual([g3p?.x, g3p?.y])
      expect(
        map.ports.some((p) => p.toPathway === 'lipid-synthesis' && p.owner === 'glycolysis'),
      ).toBe(false)
      expect(edge('glycerol-3-phosphate-acyltransferase').to).toBe(
        'lysophosphatidic-acid@er-membrane',
      )
    })
  })

  test('lipolysen: én rad, og hver lipase gir en fettsyre som grener til sin egen kopi', () => {
    const rows = LIPASES.map(edge)
    expect(rows.map((e) => [e.from, e.to])).toEqual([
      ['triacylglycerol@cytosol', 'diacylglycerol@cytosol'],
      ['diacylglycerol@cytosol', 'monoacylglycerol'],
      ['monoacylglycerol', 'glycerol'],
    ])
    // Glyserol er en kopi av stasjonen i glukoneogenese fra glyserol.
    expect(node('glycerol').owner).toBe('gluconeogenesis-from-glycerol')
    const acids = ghostsOf('lipolysis').filter((g) => g.key === 'fatty-acid')
    expect(acids).toHaveLength(3)
    const ends = rows.map((e) => e.branches.map((b) => b.node))
    for (const e of ends) expect(e).toEqual(['fatty-acid'])
    expect(
      new Set(rows.flatMap((e) => e.ghostEnds.filter((k) => k.includes('fatty-acid')))).size,
    ).toBe(3)
    // Triacylglyserol og diacylglyserol i cytosol er andre stasjoner enn de på ER-membranen.
    expect(node('triacylglycerol@cytosol').compartment).toBe('cytosol')
    expect(node('diacylglycerol@cytosol').compartment).toBe('cytosol')
    // Forelesningen legger lipolysen til fettvevet: reguleringen av hormonsensitiv lipase er
    // merket med vevet, og sammendraget sier det.
    const hsl = graph.reactions.get('hormone-sensitive-lipase')
    expect(
      hsl?.regulation?.every((r) => r.tissues === undefined || r.tissues.includes('adipose')),
    ).toBe(true)
    expect(graph.pathways.get('lipolysis')?.summary).toContain('fettvev')
  })

  test('trinnene har retningen fra innholdet', () => {
    for (const id of [...TAG, ...PL, ...LIPASES, ...FAS, ...CHOLESTEROL]) {
      const v = views.find((x) => x.reaction.id === id)
      expect(v, id).toBeDefined()
      const reversible = graph.reactions.get(id)?.reversible
      expect(
        v?.heads.some((h) => h.kind === 'return' || h.kind === 'doubleReturn'),
        id,
      ).toBe(reversible)
    }
  })

  test('nivået «celle»: fettsyresyntesen, lipidsyntesen og lipolysen er linjer med navn i lipidfamilien', () => {
    const far = computeFar(graph, map)
    expect(far.conflicts).toEqual([])
    const route = (id: string) => far.routes.find((r) => r.pathway === id)
    const fas = route('fatty-acid-synthesis')
    expect(fas?.status).toBe('drawn')
    expect([fas?.family, fas?.rank]).toEqual(['lipid', 2])
    expect(fas?.name?.text).toBe('fettsyresyntese')
    const lip = route('lipid-synthesis')
    expect(lip?.status).toBe('drawn')
    expect([lip?.family, lip?.rank]).toEqual(['lipid', 3])
    expect([...(lip?.members ?? [])].sort()).toEqual([
      'glycerophospholipid-synthesis',
      'lipid-synthesis',
      'lipid-synthesis-from-glycerol',
    ])
    const lipolysis = route('lipolysis')
    expect(lipolysis?.status).toBe('drawn')
    expect([lipolysis?.family, lipolysis?.rank]).toEqual(['lipid', 3])
    // Fettsyresyntesen er en rang 2-vei og har navn fra trinn 1, som de andre.
    expect(fas?.name?.from).toBe(1)
    // Lipolysen skjer i fettvev (forelesningen), men står i levercellen: vevet står i navnet
    // i nivået «celle», og et merke under raden sier det fra nivået «vei».
    const shown = (lipolysis?.name?.places ?? []).filter((p) => p !== null)
    expect(shown.length).toBeGreaterThan(0)
    for (const place of shown) expect(place.lines.join(' ')).toContain('fettvev')
    const art = cellArtFor(graph)?.art
    const callout = art?.labels.find((l) => l.kind === 'callout' && l.text.includes('fettvev'))
    expect(callout?.lod).toBe('mid')
    if (!callout) throw new Error('merket for fettvev mangler')
    expect(callout.y).toBeGreaterThan(node('triacylglycerol@cytosol').y)
    expect(callout.y - node('triacylglycerol@cytosol').y).toBeLessThan(400)
    // Delområdene har ingen egne linjer.
    expect(route('glycerophospholipid-synthesis')).toBeUndefined()
    expect(route('lipid-synthesis-from-glycerol')).toBeUndefined()
    // Antydningene for lipidsyntesen og fettsyresyntesen er borte.
    expect(far.routes.filter((r) => r.status === 'planned' && r.family === 'lipid')).toEqual([])
    // Kolesterolsyntesen er en rang 2-vei med egen linje. Navnet vises fra trinn 2: på trinn 1
    // står navnene på pentosefosfatveien og fettsyresyntesen der (som fremhevet har den plass).
    const chol = route('cholesterol-synthesis')
    expect(chol?.status).toBe('drawn')
    expect([chol?.family, chol?.rank]).toEqual(['lipid', 2])
    expect(chol?.name?.from).toBe(2)
    expect(chol?.name?.lit[1]).not.toBeNull()
    expect(route('cholesterol-esterification')).toBeUndefined()
    expect(route('bile-acid-synthesis')).toBeUndefined()
  })
})

describe('validering: fromCopy', () => {
  const raw: RawFiles = {
    ...import.meta.glob<string>('/content/**/*.{yaml,yml}', {
      query: '?raw',
      import: 'default',
      eager: true,
    }),
    ...import.meta.glob<string>('/layout/**/*.{yaml,yml}', {
      query: '?raw',
      import: 'default',
      eager: true,
    }),
  }
  const codes = (path: string, from: string, to: string) => {
    const text = raw[path]
    if (!text?.includes(from)) throw new Error(`fant ikke «${from}» i ${path}`)
    return buildFromFiles({ ...raw, [path]: text.replace(from, to) }).problems.map(
      (p) => `${p.code} ${p.path ?? ''}`,
    )
  }

  test('fromCopy er for et trinn med samme hovedstoff på begge sider', () => {
    expect(
      codes(
        '/layout/fatty-acid-synthesis.yaml',
        '  acetyl-coa-carboxylase: { side: left, enzymeAt: 0.7 }',
        '  acetyl-coa-carboxylase: { side: left, enzymeAt: 0.7, fromCopy: true }',
      ),
    ).toContain('unknown-reference edges.acetyl-coa-carboxylase.fromCopy')
  })

  test('fromCopy trenger en kopi trinnet kan bruke', () => {
    expect(
      codes(
        '/layout/fatty-acid-synthesis.yaml',
        'steps: [fatty-acid-synthase-elongation]',
        'steps: [fatty-acid-synthase-release]',
      ),
    ).toContain('unknown-reference edges.fatty-acid-synthase-elongation.fromCopy')
  })

  test('toCopy og fromCopy kan ikke settes sammen', () => {
    expect(
      codes(
        '/layout/fatty-acid-synthesis.yaml',
        'fatty-acid-synthase-elongation: { fromCopy: true,',
        'fatty-acid-synthase-elongation: { toCopy: true, fromCopy: true,',
      ),
    ).toContain('schema edges.fatty-acid-synthase-elongation.fromCopy')
  })
})
