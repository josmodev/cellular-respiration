// Aminosyrene og ureasyklusen på kartet (moduluke 15): glutamatdehydrogenase og NH₄⁺ i
// matriks øst for α-ketoglutarat, ureasyklusen som en sløyfe over østveggen av mitokondriet,
// og direkte deaminering av serin og treonin i cytosol under pyruvat. Shunten og ureasyntesen
// fra glutamat har ingen egne streker: alle trinnene deres er tegnet av andre veier.
//
// De generelle reglene (ingen overlapp, stasjoner i sitt område, hver reaksjon tegnet én gang)
// står i tests/layout.test.ts og gjelder også her. Testene under er for det som er nytt.
import { describe, expect, test } from 'vitest'
import { computeFar, type FarNamePlace, worldBox } from '../src/derive/far'
import { type Box, computeLayout, ghostViewKey, pathAnchor, pathLength } from '../src/derive/layout'
import { weekIndex, weeksOf } from '../src/derive/moduleWeeks'
import { NAME_TIER_SCALES } from '../src/map/lod'
import { pathwaySteps } from '../src/model/graph'
import { loadGraph } from '../src/model/load'
import { formatProblem } from '../src/model/problem'
import { buildEdgeViews } from '../src/map/view'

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

const DRAWN = [
  'amino-acid-metabolism',
  'direct-deamination',
  'urea-cycle',
  'aspartate-argininosuccinate-shunt',
  'urea-synthesis-from-glutamate',
]
const UREA = [
  'carbamoyl-phosphate-synthetase-1',
  'ornithine-transcarbamoylase',
  'citrulline-export',
  'argininosuccinate-synthetase',
  'argininosuccinate-lyase',
  'arginase',
  'ornithine-import',
]

describe('aminosyrene og ureasyklusen på kartet', () => {
  test('innholdet og layouten er uten feil, og fem av de sju veiene er tegnet', () => {
    expect(problems.map(formatProblem)).toEqual([])
    for (const id of DRAWN) {
      expect(graph.pathways.get(id)?.status, id).toBe('active')
      expect(graph.layout.pathways.has(id), id).toBe(true)
    }
    // Veiene mellom organene tegnes ikke i levercellen.
    for (const id of ['glutamine-nitrogen-transport', 'glucose-alanine-cycle']) {
      expect(graph.pathways.get(id)?.status, id).toBe('drafted')
      expect(graph.layout.pathways.has(id), id).toBe(false)
    }
  })

  test('direkte deaminering: hovedsporet går til ketosyren, NH₄⁺ er grenen', () => {
    // Forelesningen (s. 10) tegner serin → pyruvat og treonin → α-ketobutyrat som hovedpil,
    // med NH₃ som sidepil.
    const serine = edge('serine-dehydratase')
    expect(serine.from).toBe('serine')
    const pyruvate = map.ghosts.find(
      (g) => g.owner === 'direct-deamination' && g.key === 'pyruvate',
    )
    if (!pyruvate) throw new Error('kopien av pyruvat mangler')
    expect(serine.ghostEnds).toContain(ghostViewKey(pyruvate))
    expect(serine.branches.map((b) => [b.node, b.role])).toEqual([['ammonium@cytosol', 'product']])
    const threonine = edge('threonine-dehydratase')
    expect([threonine.from, threonine.to]).toEqual(['threonine', 'alpha-ketobutyrate'])
    expect(threonine.branches.map((b) => [b.node, b.role])).toEqual([
      ['ammonium@cytosol', 'product'],
    ])
  })

  test('hver vei tegner sine egne trinn, og de delte er tegnet der de var fra før', () => {
    expect(edge('glutamate-dehydrogenase').pathway).toBe('amino-acid-metabolism')
    expect(edge('serine-dehydratase').pathway).toBe('direct-deamination')
    expect(edge('threonine-dehydratase').pathway).toBe('direct-deamination')
    for (const id of UREA) expect(edge(id).pathway, id).toBe('urea-cycle')
    // Transamineringene, fumarase og malatdehydrogenase tegnes av veiene som hadde dem.
    expect(edge('alanine-aminotransferase').pathway).toBe('gluconeogenesis-from-alanine')
    expect(edge('aspartate-aminotransferase-mitochondrial').pathway).toBe(
      'malate-aspartate-shuttle',
    )
    expect(edge('fumarase').pathway).toBe('tca-cycle')
    expect(edge('malate-dehydrogenase').pathway).toBe('tca-cycle')
    // Shunten og ureasyntesen fra glutamat har ingen egne streker.
    for (const id of ['aspartate-argininosuccinate-shunt', 'urea-synthesis-from-glutamate']) {
      expect(
        map.edges.filter((e) => e.pathway === id),
        id,
      ).toEqual([])
      expect(
        map.links.filter((l) => l.owner === id),
        id,
      ).toEqual([])
      const steps = pathwaySteps(graph, id).map((s) => s.reaction.id)
      for (const step of steps)
        expect(
          map.edges.some((e) => e.reaction === step),
          step,
        ).toBe(true)
    }
  })

  test('glutamatdehydrogenase går fra glutamat til ringens α-ketoglutarat og grener til NH₄⁺', () => {
    const gdh = edge('glutamate-dehydrogenase')
    expect(gdh.from).toBe('glutamate@matrix')
    expect(gdh.to).toBe('alpha-ketoglutarate')
    // Vannrett inn på ringen fra øst, der stubben «til og fra aminosyrer» sto.
    expect(gdh.start.y).toBe(gdh.end.y)
    expect(gdh.start.x).toBeGreaterThan(gdh.end.x)
    expect(gdh.branches.map((b) => b.node)).toEqual(['ammonium@matrix'])
    expect(map.ports.some((p) => p.from === 'alpha-ketoglutarate')).toBe(false)
    // Karbamylfosfatsyntetase I tar NH₄⁺ i matriks, ikke NH₄⁺ fra den direkte deamineringen.
    expect(edge('carbamoyl-phosphate-synthetase-1').from).toBe('ammonium@matrix')
    const inMatrix = node('ammonium@matrix')
    const inCytosol = node('ammonium@cytosol')
    expect(inMatrix.compartment).toBe('matrix')
    expect(inCytosol.compartment).toBe('cytosol')
    expect(Math.hypot(inMatrix.x - inCytosol.x, inMatrix.y - inCytosol.y)).toBeGreaterThan(2000)
    // Glutamin kommer fra andre vev: en stubb inn til NH₄⁺ i matriks.
    const glutamine = map.ports.find(
      (p) => p.toPathway === 'glutamine-nitrogen-transport' && p.dir === 'in',
    )
    expect(glutamine?.from).toBe('ammonium@matrix')
  })

  describe('ureasyklusen', () => {
    test('sløyfen går over østveggen: ornitin og citrullin i matriks og i cytosol', () => {
      const matrix = graph.layout.world?.compartments.matrix?.rect
      if (!matrix) throw new Error('matriks mangler form')
      const east = matrix[0] + matrix[2]
      for (const key of ['ornithine@matrix', 'citrulline@matrix', 'carbamoyl-phosphate@matrix']) {
        expect(node(key).x, key).toBeLessThan(east)
      }
      for (const key of [
        'ornithine@cytosol',
        'citrulline@cytosol',
        'argininosuccinate',
        'arginine',
        'urea',
      ]) {
        expect(node(key).x, key).toBeGreaterThan(east)
      }
    })

    test('hovedsporet går rundt sløyfen, og transportene går vannrett gjennom en bærer i den indre membranen', () => {
      const around = UREA.slice(1).map((id) => [edge(id).from, edge(id).to])
      expect(around).toEqual([
        ['ornithine@matrix', 'citrulline@matrix'],
        ['citrulline@matrix', 'citrulline@cytosol'],
        ['citrulline@cytosol', 'argininosuccinate'],
        ['argininosuccinate', 'arginine'],
        ['arginine', 'ornithine@cytosol'],
        ['ornithine@cytosol', 'ornithine@matrix'],
      ])
      for (const id of ['citrulline-export', 'ornithine-import']) {
        const e = edge(id)
        expect(e.protein?.membrane, id).toBe('imm')
        expect(e.protein?.glyph, id).toBe('carrier')
        expect(e.start.y, id).toBe(e.end.y)
      }
      // Grenene: karbamylfosfat løper inn, fumarat og urea grener ut.
      expect(edge('ornithine-transcarbamoylase').branches.map((b) => [b.node, b.role])).toEqual([
        ['carbamoyl-phosphate@matrix', 'substrate'],
      ])
      expect(edge('arginase').branches.map((b) => [b.node, b.role])).toEqual([['urea', 'product']])
    })

    test('aspartat og fumarat er stiplede kopier, uten strek over membranene', () => {
      const ghosts = map.ghosts.filter((g) => g.owner === 'urea-cycle')
      expect(ghosts.map((g) => g.key).sort()).toEqual(['aspartate@cytosol', 'fumarate'])
      const lyase = edge('argininosuccinate-lyase')
      const fumarate = ghosts.find((g) => g.key === 'fumarate')
      if (!fumarate) throw new Error('kopien av fumarat mangler')
      expect(lyase.ghostEnds).toContain(ghostViewKey(fumarate))
      // Kopien er av ringens stasjon for fumarat («gå til»), ikke en ny stasjon.
      expect(map.nodes.get('fumarate')?.owner).toBe('tca-cycle')
      // Forelesningen (s. 19) tegner fumarat → malat → oksaloacetat → aspartat i cytosol, og
      // innholdet har ingen transport av fumarat over membranene: ingen ledestrek fra kopien.
      expect(map.leads.filter((l) => l.owner === 'urea-cycle')).toEqual([])
      // Figurene tegner argininosuksinatlyase énveis. Det står i panelet, som for de andre
      // trinnene med reversibleInLecture: false; hodet tilbake tegnes som ellers.
      expect(graph.reactions.get('argininosuccinate-lyase')?.reversibleInLecture).toBe(false)
      expect(lyase.faintReturn).toBe(false)
    })
    test('urea går ut til blodet og nyrene, som sammendraget av ureasyklusen sier', () => {
      const out = map.ports.find((p) => p.from === 'urea')
      expect(out?.dir).toBe('out')
      expect(out?.label).toBe('til blodet og nyrene')
      // Teksten på stubben gjentar bare innholdet: urea sendes ut i blodet og skilles ut av
      // nyrene.
      const summary = graph.pathways.get('urea-cycle')?.summary ?? ''
      expect(summary).toContain('sendes ut i blodet')
      expect(summary).toContain('skilles ut av')
      expect(summary).toContain('nyrene')
    })
  })

  test('nivået «celle»: ureasyklusen er én lukket sløyfe, og aminosyrene og hemsyntesen har egne navn', () => {
    const far = computeFar(graph, map)
    expect(far.conflicts).toEqual([])
    const urea = far.routes.find((r) => r.pathway === 'urea-cycle')
    expect(urea?.status).toBe('drawn')
    expect(urea?.family).toBe('nitrogen')
    expect(urea?.rank).toBe(2)
    expect(urea?.name?.text).toBe('ureasyklusen')
    // Sløyfen ender der den begynner.
    const d = urea?.d ?? ''
    const numbers = d.match(/-?\d+(\.\d+)?/g)?.map(Number) ?? []
    expect(numbers.slice(0, 2)).toEqual(numbers.slice(-2))
    expect([...(urea?.members ?? [])].sort()).toEqual([
      'aspartate-argininosuccinate-shunt',
      'urea-cycle',
      'urea-synthesis-from-glutamate',
    ])
    // Aminosyremetabolismen er en egen sidevei med eget navn (tegneplanen §2.1 og §6), og den
    // direkte deamineringen hører til den. Fokus på den direkte deamineringen lyser derfor
    // ikke opp ureasløyfen.
    const amino = far.routes.find((r) => r.pathway === 'amino-acid-metabolism')
    expect(amino?.status).toBe('drawn')
    expect(amino?.family).toBe('nitrogen')
    expect(amino?.rank).toBe(3)
    expect(amino?.name?.text).toBe('aminosyrer')
    expect([...(amino?.members ?? [])].sort()).toEqual([
      'amino-acid-metabolism',
      'direct-deamination',
    ])
    expect(far.routes.some((r) => r.pathway === 'direct-deamination')).toBe(false)
    // Hemsyntesen (ikke tegnet) er en antydning i nivået «celle» med familien nitrogen, som
    // før. Navnet har standardtrinnet for planlagte veier (ingen `from` i layout/world.yaml).
    const heme = far.routes.find((r) => r.pathway === 'heme-synthesis')
    expect(heme?.status).toBe('planned')
    expect(heme?.family).toBe('nitrogen')
    expect(heme?.rank).toBe(3)
    expect(heme?.name?.text).toBe('hemsyntese')
    expect(heme?.name?.wanted).toBe(2)
    expect(heme?.name?.from).toBeGreaterThanOrEqual(2)
    expect(heme?.hint).not.toBeNull()
    // Ureasyklusen (rang 2, ukens forelesningsstoff) har sløyfe og navn fra trinn 1.
    expect(urea?.name?.from).toBe(1)
    expect(urea?.from).toBe(1)
    expect(far.routes.find((r) => r.pathway === 'tca-cycle')?.members).toEqual(['tca-cycle'])
  })

  test('nivået «celle»: hvert navn i nitrogenfamilien står nærmest sin egen strek eller antydning', () => {
    // Før sto «hemsyntese» i forlengelsen av streken fra α-ketoglutarat og ble lest som navnet
    // på den, mens «aminosyrer» sto i cytosol uten strek. Avstanden regnes fra selve navnet
    // (uten ukeflagget) ved trinnets typiske skala. Plassene for en fremhevet vei regnes med
    // når veien kan fremheves: den er tegnet (fokus) eller hører til en moduluke. Hemsyntesen
    // kan ikke det ennå (layout/world.yaml).
    const far = computeFar(graph, map)
    const weeks = weekIndex(graph)
    const canLight = (route: (typeof far.routes)[number]) => {
      const found = weeks.pathways.get(route.pathway)
      return route.status === 'drawn' || (found !== undefined && weeksOf(found).length > 0)
    }
    expect(canLight(far.routes.find((r) => r.pathway === 'heme-synthesis')!)).toBe(false)
    const points = (d: string) =>
      d
        .split(/(?=M)/)
        .map((part) => part.trim())
        .filter((part) => /[LC]/.test(part))
        .flatMap((part) => {
          const length = pathLength(part)
          const n = Math.max(1, Math.ceil(length / 20))
          return Array.from({ length: n + 1 }, (_, i) => pathAnchor(part, (length * i) / n))
        })
    const distance = (box: Box, pts: readonly { x: number; y: number }[]) =>
      Math.min(
        ...pts.map((p) => {
          const dx = Math.max(box.x - p.x, 0, p.x - (box.x + box.w))
          const dy = Math.max(box.y - p.y, 0, p.y - (box.y + box.h))
          return Math.hypot(dx, dy)
        }),
      )
    const lines = far.routes
      .filter((r) => r.status === 'drawn')
      .map((r) => ({ pathway: r.pathway, pts: points(r.d) }))
    const nitrogen = far.routes.filter((r) => r.family === 'nitrogen' && r.name)
    expect(nitrogen.map((r) => r.pathway).sort()).toEqual([
      'amino-acid-metabolism',
      'deoxyribonucleotide-synthesis',
      'heme-synthesis',
      'nucleotide-phosphorylation',
      'purine-degradation-amp-via-imp',
      'purine-salvage',
      'purine-synthesis',
      'pyrimidine-synthesis',
      'thymidylate-synthesis',
      'urea-cycle',
    ])
    let checked = 0
    for (const route of nitrogen) {
      const own = points(route.status === 'drawn' ? route.d : (route.hint?.d ?? ''))
      expect(own.length, route.pathway).toBeGreaterThan(0)
      const places: [string, number, FarNamePlace | null][] = [
        ...(route.name?.places ?? []).map((p, t): [string, number, FarNamePlace | null] => [
          'vanlig',
          t,
          p,
        ]),
        ...(canLight(route) ? (route.name?.lit ?? []) : []).map(
          (p, t): [string, number, FarNamePlace | null] => ['fremhevet', t, p],
        ),
      ]
      for (const [kind, tier, place] of places) {
        if (!place) continue
        const box = worldBox(place, place.box, NAME_TIER_SCALES[tier])
        const mine = distance(box, own)
        for (const other of lines) {
          if (other.pathway === route.pathway) continue
          expect(
            mine,
            `${route.pathway} (${kind}, trinn ${tier}) står nærmere ${other.pathway}`,
          ).toBeLessThan(distance(box, other.pts))
        }
        checked++
      }
    }
    expect(checked).toBeGreaterThan(3)
  })

  test('trinnene i ureasyklusen har retningen fra innholdet', () => {
    for (const id of UREA) {
      const v = views.find((x) => x.reaction.id === id)
      expect(v, id).toBeDefined()
      const reversible = graph.reactions.get(id)?.reversible
      expect(
        v?.heads.some((h) => h.kind === 'return'),
        id,
      ).toBe(reversible)
    }
  })
})
