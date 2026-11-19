// Glykogenmetabolismen på kartet (moduluke 14): de to motsatte sporene mellom
// glukose-1-fosfat og glykogenkornet, signalkaskaden mellom dem, avgreningen vest for
// kornet og leverens vei, som ender i glukose-6-fosfatase i ER-lumen.
//
// De generelle reglene (ingen overlapp, stasjoner i sitt område) står i tests/layout.test.ts
// og gjelder også her. Testene under er for det som er nytt med glykogen.
import { render } from 'svelte/server'
import { describe, expect, test } from 'vitest'
import { cascadeEntries, cascadeModel } from '../src/derive/cascade'
import {
  type Box,
  boxesOverlap,
  computeLayout,
  enzymeBlock,
  enzymeBlockBox,
  enzymeGap,
  GRANULE,
  nodeLift,
  nodeRadius,
  pathAnchor,
  pathLength,
  stationLabelBox,
} from '../src/derive/layout'
import { pathwaySteps } from '../src/model/graph'
import { buildFromFiles, loadGraph, type RawFiles } from '../src/model/load'
import { formatProblem } from '../src/model/problem'
import { Enzyme } from '../src/model/schema'
import {
  buildCascadeViews,
  CASCADE,
  CASCADE_LIMITS,
  cascadeNodeBox,
  cascadeShown,
  discBox,
  tokenBox,
} from '../src/map/cascade'
import { granuleArt } from '../src/map/granule'
import {
  blockRing,
  chipLabel,
  chipWidth,
  enzymeLineWidths,
  enzymeText,
  stationTexts,
} from '../src/map/labels'
import { labelScale, NEAR_LABEL_SCALE } from '../src/map/lod'
import MapCascade from '../src/map/MapCascade.svelte'
import { app } from '../src/store/app.svelte'
import { pathwayEdgeStates } from '../src/map/week'
import {
  arcClearanceOf,
  badgeBox,
  buildEdgeViews,
  buildStationViews,
  chipRegulations,
  pendantBoxes,
  targetOf,
} from '../src/map/view'
import { cofactorBoxes } from '../src/derive/layout'
import { arcParticipants } from '../src/map/view'
import { participantsText } from '../src/map/labels'

const { graph, problems } = loadGraph()
const map = computeLayout(graph)
const views = buildEdgeViews(graph, map)
const edge = (id: string) => {
  const found = map.edges.find((e) => e.reaction === id)
  if (!found) throw new Error(`${id} er ikke tegnet`)
  return found
}
const view = (id: string) => {
  const found = views.find((v) => v.reaction.id === id)
  if (!found) throw new Error(`${id} er ikke tegnet`)
  return found
}
const PATHWAYS = ['glycogenesis', 'glycogenolysis', 'glycogenolysis-liver', 'glycogen-debranching']

describe('glykogenmetabolismen på kartet', () => {
  test('innholdet og layouten er uten feil, og de fire veiene er tegnet', () => {
    expect(problems.map(formatProblem)).toEqual([])
    for (const id of PATHWAYS) {
      expect(graph.pathways.get(id)?.status, id).toBe('active')
      expect(graph.layout.pathways.has(id), id).toBe(true)
    }
    // Alle trinnene er tegnet: som kanter, eller som vedheng til en kofaktorbue.
    const drawn = new Set([
      ...map.edges.map((e) => e.reaction),
      ...map.pendants.map((p) => p.reaction),
    ])
    for (const id of PATHWAYS) {
      for (const { reaction } of pathwaySteps(graph, id)) {
        expect(drawn.has(reaction.id), `${id}: ${reaction.id}`).toBe(true)
      }
    }
  })

  test('området: utvidet inn i ledig cytosol, og bare de fire veiene har tatt det over', () => {
    const zones = map.zones.filter((z) => PATHWAYS.includes(z.pathway))
    const main = zones.find((z) => z.pathway === 'glycogenolysis' && !z.within && !z.partOf)
    expect(main?.box).toEqual({ x: 180, y: 720, w: 1100, h: 310 })
    // De tre andre ligger i samme område uten egen linje og eget navn i nivået «celle».
    for (const id of ['glycogenesis', 'glycogen-debranching', 'glycogenolysis-liver']) {
      const zone = zones.find((z) => z.pathway === id)
      expect([zone?.within, zone?.partOf], id).toEqual(['glycogenolysis', undefined])
    }
    // Naboområdene er der de var.
    const box = (id: string) => map.zones.find((z) => z.pathway === id)?.box
    expect(box('galactose-metabolism')).toEqual({ x: 320, y: 540, w: 900, h: 170 })
    expect(box('f26bp-regulation')).toEqual({ x: 320, y: 1040, w: 900, h: 190 })
    expect(box('glycolysis')).toEqual({ x: 1300, y: 520, w: 1100, h: 2400 })
    // Den planlagte samleveien finnes ikke lenger, og stubben «til glykogen» er borte.
    expect(graph.pathways.has('glycogen-metabolism')).toBe(false)
    expect(map.ports.some((p) => p.toPathway === 'glycogen-metabolism')).toBe(false)
  })

  test('stasjonene står i området, og ingenting her når inn i naboområdene på nivået «reaksjon»', () => {
    const owned = [...map.nodes.values()].filter((n) => PATHWAYS.includes(n.owner))
    expect(owned.map((n) => n.key).sort()).toEqual([
      'glucose-1-phosphate',
      'glycogen',
      'udp-glucose',
    ])
    const scale = NEAR_LABEL_SCALE
    const boxes: { what: string; box: Box }[] = []
    for (const node of owned) {
      const m = graph.metabolites.get(node.metabolite)
      if (!m) continue
      const { name, abbr } = stationTexts(m, node.short)
      boxes.push({
        what: `navn ${node.key}`,
        box: stationLabelBox(node, abbr ? `${name} ${abbr}` : name, scale),
      })
    }
    const own = map.edges.filter((e) => PATHWAYS.includes(e.pathway))
    for (const e of own) {
      const v = view(e.reaction)
      boxes.push({ what: `trinnummer ${e.reaction}`, box: badgeBox(v, 'near', scale) })
      const step = pathwaySteps(graph, e.pathway).find((s) => s.reaction.id === e.reaction)
      if (step?.enzyme) {
        const text = enzymeText(step.enzyme)
        const chips = chipRegulations(map, step.reaction).map((r) => chipWidth(chipLabel(graph, r)))
        const block = enzymeBlock(
          e.normal,
          enzymeLineWidths(text.lines, text.name),
          chips,
          enzymeGap(v.rateLimiting),
          blockRing(e),
          text.name,
        )
        boxes.push({ what: `enzym ${e.reaction}`, box: enzymeBlockBox(e, block, scale) })
      }
      if (step) {
        const beside = arcParticipants(graph, step, false)
        cofactorBoxes(
          e,
          participantsText(graph, beside.used),
          participantsText(graph, beside.made),
          scale,
          arcClearanceOf(v),
        ).forEach((box) => boxes.push({ what: `kofaktor ${e.reaction}`, box }))
      }
      pendantBoxes(v, scale).forEach((box) => boxes.push({ what: `vedheng ${e.reaction}`, box }))
    }
    const galactose = map.zones.find((z) => z.pathway === 'galactose-metabolism')?.box
    if (!galactose) throw new Error('galaktoseområdet mangler')
    const found = boxes.filter((b) => boxesOverlap(b.box, galactose)).map((b) => b.what)
    expect(found).toEqual([])
    // Glykolysens navn og enzymblokker ved glukose-6-fosfat er ikke dekket.
    const hk = view('hexokinase')
    const hkBox = hk.block ? enzymeBlockBox(hk.edge, hk.block, scale) : null
    if (!hkBox) throw new Error('heksokinase har ikke enzymblokk')
    expect(boxes.filter((b) => boxesOverlap(b.box, hkBox, 2 * scale)).map((b) => b.what)).toEqual(
      [],
    )
  })

  test('glykogenkornet er stasjonen: en figur i verdensenheter som pilene stopper ved', () => {
    const granule = map.nodes.get('glycogen')
    expect(granule?.glyph).toBe('granule')
    if (!granule) throw new Error('kornet mangler')
    expect(nodeRadius(granule)).toBe(0)
    expect(nodeLift(granule)).toBe(GRANULE.radius)
    // Pilen fra glykogensyntase stopper ved kanten av kornet, på alle zoomnivåer.
    const gs = view('glycogen-synthase')
    const head = gs.heads.find((h) => h.x === granule.x && h.y === granule.y)
    expect(head?.lift).toBe(GRANULE.radius)
    expect(gs.shafts[0].end.w).toBe(GRANULE.radius)
    // Pilen ut fra kornet (glykogenfosforylase) starter også ved kanten.
    expect(view('glycogen-phosphorylase').fromLift).toBe(GRANULE.radius)
    // Kopiene av glykogen er vanlige stiplede ringer, ikke korn.
    const station = buildStationViews(graph, map).filter((s) => s.metabolite.id === 'glycogen')
    expect(station.filter((s) => s.ghost).every((s) => s.node.glyph === undefined)).toBe(true)
    // Figuren: forgrenede kjeder ut fra midten, og endene ligger inne i kornet.
    const art = granuleArt()
    expect(art.branches.length).toBeGreaterThanOrEqual(6)
    expect(art.ends.split('M').length - 1).toBeGreaterThan(12)
    for (const unit of art.units) {
      expect(Math.hypot(unit.x, unit.y)).toBeLessThan(GRANULE.radius)
    }
  })

  test('to motsatte spor: syntesen øverst mot vest, nedbrytningen nederst mot øst', () => {
    const g1p = map.nodes.get('glucose-1-phosphate')
    const granule = map.nodes.get('glycogen')
    if (!g1p || !granule) throw new Error('stasjonene mangler')
    const gs = edge('glycogen-synthase')
    const gp = edge('glycogen-phosphorylase')
    expect([gs.from, gs.to]).toEqual(['udp-glucose', 'glycogen'])
    expect([gp.from, gp.to]).toEqual(['glycogen', 'glucose-1-phosphate'])
    expect(gs.mid.y).toBeLessThan(granule.y)
    expect(gp.mid.y).toBeGreaterThan(granule.y)
    expect(g1p.x).toBeGreaterThan(granule.x)
    // Begge er hastighetsbegrensende: romben.
    expect(view('glycogen-synthase').rateLimiting).toBe(true)
    expect(view('glycogen-phosphorylase').rateLimiting).toBe(true)
  })

  test('fosfoglukomutase er ett trinn, brukt begge veier, og flytter ingen av glykolysens pilhoder', () => {
    const pgm = map.edges.filter((e) => e.reaction === 'phosphoglucomutase')
    expect(pgm).toHaveLength(1)
    expect(pgm[0].pathway).toBe('glycogenesis')
    expect(pgm[0].dir).toBe('reverse')
    expect([pgm[0].from, pgm[0].to]).toEqual(['glucose-6-phosphate', 'glucose-1-phosphate'])
    expect(pgm[0].crowds).toBe(false)
    // Valgt glykogenolyse: trinnet går motsatt vei (mot glukose-6-fosfat).
    const states = pathwayEdgeStates(graph, map, 'glycogenolysis')
    expect(states.get('phosphoglucomutase')?.flow).toBe('reverse')
    expect(pathwayEdgeStates(graph, map, 'glycogenesis').get('phosphoglucomutase')).toBeUndefined()
    // Glykolysens hode inn til glukose-6-fosfat er like stort som før.
    for (const head of view('hexokinase').heads) expect(head.factor).toBe(1)
  })

  test('glykogenolysen i lever bruker glukose-6-fosfatase i ER-lumen: samme trinn, tegnet én gang', () => {
    const g6pase = map.edges.filter((e) => e.reaction === 'glucose-6-phosphatase')
    expect(g6pase).toHaveLength(1)
    expect(g6pase[0].pathway).toBe('gluconeogenesis')
    expect(g6pase[0].from).toBe('glucose-6-phosphate@er-lumen')
    // Valgt lever-veien: fosforylasen, mutasen og glukose-6-fosfatase er fremhevet.
    const states = pathwayEdgeStates(graph, map, 'glycogenolysis-liver')
    for (const id of ['glycogen-phosphorylase', 'phosphoglucomutase', 'glucose-6-phosphatase']) {
      expect(states.get(id)?.dimmed, id).toBeUndefined()
    }
    expect(states.get('glycogen-synthase')?.dimmed).toBe(true)
    expect(states.get('hexokinase')?.dimmed).toBe(true)
    // Veien vises samlet: fra kornet til ER-lumen.
    const target = targetOf(graph, map, { kind: 'pathway', id: 'glycogenolysis-liver' })
    expect(target?.area).toBe(true)
    expect(target?.box.x).toBeLessThan(500)
    expect((target?.box.x ?? 0) + (target?.box.w ?? 0)).toBeGreaterThan(3200)
  })

  test('pyrofosfatase henger på buen til UDP-glukose-pyrofosforylase, uten egne stasjoner', () => {
    // Pyrofosfatase henger også under PPᵢ fra aktiveringen av fettsyrer (moduluke 14).
    expect(map.pendants).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          reaction: 'pyrophosphatase',
          pathway: 'glycogenesis',
          host: 'udp-glucose-pyrophosphorylase',
        }),
        expect.objectContaining({
          reaction: 'pyrophosphatase',
          pathway: 'fatty-acid-activation',
          host: 'acyl-coa-synthetase',
        }),
      ]),
    )
    expect(map.pendants).toHaveLength(2)
    expect(map.edges.some((e) => e.reaction === 'pyrophosphatase')).toBe(false)
    expect(map.nodes.has('ppi')).toBe(false)
    const host = view('udp-glucose-pyrophosphorylase')
    expect(host.outText).toBe('PPᵢ')
    expect(host.pendants.map((p) => [p.pendant.number, p.text, p.name?.text])).toEqual([
      [3, 'PPᵢ + H₂O → 2 Pᵢ', 'pyrofosfatase'],
    ])
    // Et valg av trinnet viser trinnet det henger på.
    // Henger trinnet flere steder, flyr kartet til vedhenget nærmest der man står.
    const target = targetOf(graph, map, { kind: 'reaction', id: 'pyrophosphatase' }, host.edge.mid)
    expect([target?.x, target?.y]).toEqual([host.edge.mid.x, host.edge.mid.y])
  })

  test('forgreningen og avgreningen: fra kornet til én felles kopi av glykogen, så til glukose', () => {
    const branching = edge('glycogen-branching')
    const transferase = edge('debranching-transferase')
    const glucosidase = edge('debranching-glucosidase')
    const granule = map.nodes.get('glycogen')
    // Begge går fra kornet til samme kopi (toCopy, og avgreningen låner kopien).
    for (const e of [branching, transferase]) {
      expect([e.start.x, e.start.y]).toEqual([granule?.x, granule?.y])
      expect(e.ghostEnds).toHaveLength(1)
    }
    expect(branching.ghostEnds).toEqual(transferase.ghostEnds)
    expect([glucosidase.start.x, glucosidase.start.y]).toEqual([branching.end.x, branching.end.y])
    expect(glucosidase.to).toBe('glucose')
    expect(glucosidase.ghostEnds).toHaveLength(2)
    // Glykogensyntase går til selve kornet, ikke til kopien.
    expect(edge('glycogen-synthase').ghostEnds).toEqual([])
  })
})

describe('signalkaskaden', () => {
  const model = cascadeModel(graph, ['glycogen-phosphorylase', 'glycogen-synthase'])

  test('leddene og pilene kommer fra reguleringene i innholdet (through)', () => {
    expect(model.conflicts).toEqual([])
    expect([...model.nodes].sort()).toEqual(
      [
        'adrenaline',
        'calcium',
        'camp',
        'glucagon',
        'insulin',
        'phosphorylase-kinase',
        'protein-kinase-a',
        'protein-phosphatase-1',
      ].sort(),
    )
    const links = Object.fromEntries(model.links.map((l) => [`${l.from}>${l.to}`, l.effect]))
    expect(links).toEqual({
      'glucagon>camp': 'activates',
      'adrenaline>camp': 'activates',
      'camp>protein-kinase-a': 'activates',
      'protein-kinase-a>phosphorylase-kinase': 'activates',
      'calcium>phosphorylase-kinase': 'activates',
      'insulin>protein-phosphatase-1': 'activates',
    })
  })

  test('pilene inn til enzymene: samme signal slår fosforylasen på og syntasen av', () => {
    const targets = Object.fromEntries(
      model.targets.map((t) => [
        `${t.from}>${t.reaction}`,
        [t.effect, t.form?.label, t.form?.active, t.form?.phosphorylated],
      ]),
    )
    expect(targets).toEqual({
      'phosphorylase-kinase>glycogen-phosphorylase': ['activates', 'a', true, true],
      'protein-phosphatase-1>glycogen-phosphorylase': ['inhibits', 'b', false, false],
      'protein-kinase-a>glycogen-synthase': ['inhibits', 'b', false, true],
      'protein-phosphatase-1>glycogen-synthase': ['activates', 'a', true, false],
    })
  })

  test('merkene på enzymene og kaskaden dekker hver regulering nøyaktig én gang', () => {
    for (const id of ['glycogen-phosphorylase', 'glycogen-synthase']) {
      const reaction = graph.reactions.get(id)
      if (!reaction) throw new Error(id)
      const chips = chipRegulations(map, reaction)
      const drawn = cascadeEntries(reaction)
      expect(chips.length + drawn.size, id).toBe(reaction.regulation.length)
      // Merkene er de allosteriske effektorene (og insulin som induserer syntasen).
      for (const chip of chips) expect(chip.through, id).toBeUndefined()
      expect(
        chips.some((r) => r.mechanism === 'covalent'),
        id,
      ).toBe(false)
    }
    const labels = (id: string) =>
      view(id).chips.map((c) => `${c.effect === 'activates' ? '+' : '−'}${c.label}`)
    // Lever og muskel: AMP gjelder bare muskel og er merket med det. Fri glukose gjelder
    // lever, som er cellen kartet tegner.
    expect(labels('glycogen-phosphorylase')).toEqual([
      '+AMP (skjelettmuskel)',
      '−G6P',
      '−ATP',
      '−glukose',
    ])
    expect(labels('glycogen-synthase')).toEqual(['+G6P', '+insulin'])
    // Andre regulerte trinn har alle merkene sine som før.
    const hk = graph.reactions.get('hexokinase')
    expect(view('hexokinase').chips).toHaveLength(hk?.regulation.length ?? -1)
  })

  test('kaskaden er tegnet ved de to enzymene, og ingenting i den overlapper', () => {
    const cascade = buildCascadeViews(graph, map).find((c) => c.owner === 'glycogenolysis')!
    expect(cascade.owner).toBe('glycogenolysis')
    expect(cascade.nodes).toHaveLength(8)
    // Formmerkene står på sporet til enzymet pilen ender i.
    for (const t of cascade.targets) {
      expect(t.token, t.from).not.toBeNull()
      const e = edge(t.reaction)
      const length = pathLength(e.d)
      const distance = Math.min(
        ...Array.from({ length: 2001 }, (_, i) => {
          const p = pathAnchor(e.d, (length * i) / 2000)
          return Math.hypot(p.x - (t.token?.x ?? 0), p.y - (t.token?.y ?? 0))
        }),
      )
      expect(distance, `${t.from}>${t.reaction}`).toBeLessThan(1)
    }
    const parts: { what: string; box: Box }[] = [
      ...cascade.nodes.map((n) => ({ what: `ledd ${n.id}`, box: cascadeNodeBox(n) })),
      ...cascade.targets.flatMap((t) =>
        t.token ? [{ what: `form ${t.from}>${t.reaction}`, box: tokenBox(t.token) }] : [],
      ),
      ...[...cascade.links, ...cascade.targets].flatMap((a) =>
        a.disc ? [{ what: `skive ${a.from}>${a.to}`, box: discBox(a.disc) }] : [],
      ),
    ]
    const found: string[] = []
    for (let i = 0; i < parts.length; i++) {
      for (let j = i + 1; j < parts.length; j++) {
        if (boxesOverlap(parts[i].box, parts[j].box, 1))
          found.push(`${parts[i].what} × ${parts[j].what}`)
      }
    }
    expect(found).toEqual([])
    // Hele kaskaden ligger i området til glykogenet.
    const zone = map.zones.find(
      (z) => z.pathway === 'glycogenolysis' && !z.within && !z.partOf,
    )?.box
    if (!zone) throw new Error('området mangler')
    expect(cascade.box.x).toBeGreaterThan(zone.x)
    expect(cascade.box.y).toBeGreaterThan(zone.y)
    expect(cascade.box.x + cascade.box.w).toBeLessThan(zone.x + zone.w)
    expect(cascade.box.y + cascade.box.h).toBeLessThan(zone.y + zone.h)
  })

  test('kaskaden dekker ikke navn, merker, buer eller spor der den vises', () => {
    const cascade = buildCascadeViews(graph, map).find((c) => c.owner === 'glycogenolysis')!
    // Største etikettskala mens kaskaden vises (den nedre grensen i hysteresen).
    const scale = labelScale(CASCADE_LIMITS[0])
    const mine = [
      ...cascade.nodes.map((n) => ({ what: `ledd ${n.id}`, box: cascadeNodeBox(n) })),
      ...[...cascade.links, ...cascade.targets].flatMap((a) =>
        a.disc ? [{ what: `skive ${a.from}>${a.to}`, box: discBox(a.disc) }] : [],
      ),
    ]
    const others: { what: string; box: Box }[] = []
    for (const v of views) {
      others.push({ what: `trinnummer ${v.reaction.id}`, box: badgeBox(v, 'near', scale) })
      if (v.block)
        others.push({ what: `enzym ${v.reaction.id}`, box: enzymeBlockBox(v.edge, v.block, scale) })
      const step = pathwaySteps(graph, v.edge.pathway).find((s) => s.reaction.id === v.reaction.id)
      if (step) {
        cofactorBoxes(v.edge, v.inText, v.outText, scale, arcClearanceOf(v)).forEach((box) =>
          others.push({ what: `kofaktor ${v.reaction.id}`, box }),
        )
      }
      pendantBoxes(v, scale).forEach((box) =>
        others.push({ what: `vedheng ${v.reaction.id}`, box }),
      )
    }
    for (const node of map.nodes.values()) {
      const m = graph.metabolites.get(node.metabolite)
      if (!m) continue
      const { name, abbr } = stationTexts(m, node.short)
      others.push({
        what: `navn ${node.key}`,
        box: stationLabelBox(node, abbr ? `${name} ${abbr}` : name, scale),
      })
    }
    const found: string[] = []
    for (const a of mine) {
      for (const b of others)
        if (boxesOverlap(a.box, b.box, 2 * scale)) found.push(`${a.what} × ${b.what}`)
      // Sporene: ingen ledd eller skive ligger oppå en linje.
      for (const e of map.edges) {
        const length = pathLength(e.d)
        for (let i = 0; i <= 120; i++) {
          const p = pathAnchor(e.d, (length * i) / 120)
          const pad = 4
          if (
            p.x > a.box.x - pad &&
            p.x < a.box.x + a.box.w + pad &&
            p.y > a.box.y - pad &&
            p.y < a.box.y + a.box.h + pad
          ) {
            found.push(`${a.what} på sporet ${e.reaction}`)
            break
          }
        }
      }
    }
    expect(found).toEqual([])
  })

  test('kaskaden vises fra litt inne i nivået «reaksjon», med slakk ved grensen', () => {
    expect(cascadeShown(false, 0.9)).toBe(false)
    expect(cascadeShown(false, CASCADE_LIMITS[1])).toBe(true)
    expect(cascadeShown(true, 0.97)).toBe(true)
    expect(cascadeShown(true, 0.9)).toBe(false)
    // Teksten i verdensenheter er minst så stor på skjermen når den vises.
    expect(CASCADE.font * CASCADE_LIMITS[0]).toBeGreaterThan(10)
  })

  test('tegningen: hver pil har tegnet sitt, og aktiv og inaktiv form skilles uten farge', () => {
    const cascade = buildCascadeViews(graph, map).find((c) => c.owner === 'glycogenolysis')!
    const { body } = render(MapCascade, { props: { view: cascade } })
    const count = (pattern: RegExp) => (body.match(pattern) ?? []).length
    expect(count(/class="mk-cascade-node/g)).toBe(8)
    const arrows = [...cascade.links, ...cascade.targets]
    const activating = arrows.filter((a) => a.effect === 'activates').length
    expect(count(/class="mk-cascade-head"/g)).toBe(activating)
    expect(count(/class="mk-cascade-bar"/g)).toBe(arrows.length - activating)
    // To aktive former (hel ring) og to inaktive (stiplet), og P-merket på de to fosforylerte.
    expect(count(/class="mk-cascade-token mk-active"/g)).toBe(2)
    expect(count(/class="mk-cascade-token"/g)).toBe(2)
    expect(count(/class="mk-cascade-phospho"/g)).toBe(2)
    expect(body).toContain('aria-label="glykogenfosforylase a (aktiv, fosforylert)"')
    expect(body).toContain('aria-label="glykogensyntase b (inaktiv, fosforylert)"')
    // Vevet står i navnet til skjermlesere: adrenalin virker også i muskel.
    expect(body).toContain('adrenalin (også skjelettmuskel)')
  })

  test('«Skjul navn»: kinasene og fosfatasen følger Enzymer, cAMP Metabolitter, signalene står', () => {
    const cascade = buildCascadeViews(graph, map).find((c) => c.owner === 'glycogenolysis')!
    const group = Object.fromEntries(cascade.nodes.map((n) => [n.id, n.hide]))
    expect(group).toEqual({
      'protein-phosphatase-1': 'enzymes',
      'protein-kinase-a': 'enzymes',
      'phosphorylase-kinase': 'enzymes',
      camp: 'metabolites',
      glucagon: null,
      adrenaline: null,
      insulin: null,
      calcium: null,
    })
    const hiddenLabels = (hide: 'enzymes' | 'metabolites') => {
      app.setHidden(hide, true)
      try {
        const { body } = render(MapCascade, { props: { view: cascade } })
        return (body.match(/data-reveal="[^"]+"/g) ?? []).sort()
      } finally {
        app.setHidden(hide, false)
      }
    }
    expect(hiddenLabels('enzymes')).toEqual([
      'data-reveal="phosphorylase-kinase"',
      'data-reveal="protein-kinase-a"',
      'data-reveal="protein-phosphatase-1"',
    ])
    expect(hiddenLabels('metabolites')).toEqual(['data-reveal="camp"'])
  })

  test('et ledd lyser opp det det setter i gang: glukagon gir fosforylase a og syntase b', () => {
    const cascade = buildCascadeViews(graph, map).find((c) => c.owner === 'glycogenolysis')!
    const formsFrom = (id: string) =>
      cascade.targets
        .filter((t) => cascade.reach.get(id)?.has(`${t.from}>${t.reaction}`) && t.token)
        .map((t) => `${t.reaction} ${t.token?.label}`)
        .sort()
    expect(formsFrom('glucagon')).toEqual(['glycogen-phosphorylase a', 'glycogen-synthase b'])
    expect(formsFrom('insulin')).toEqual(['glycogen-phosphorylase b', 'glycogen-synthase a'])
    expect(formsFrom('calcium')).toEqual(['glycogen-phosphorylase a'])
  })
})

describe('validering av det nye i skjemaet', () => {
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

  test('through peker på en annen regulator av samme enzym', () => {
    expect(
      codes('/content/reactions/glycogen.yaml', 'through: protein-phosphatase-1', 'through: atp'),
    ).toContain('unknown-reference regulation[1].through')
  })

  test('hvert ledd i kaskaden har en plass, og et ukjent ledd meldes', () => {
    expect(codes('/layout/glycogenolysis.yaml', '    calcium: [', '    oxygen: [')).toEqual(
      expect.arrayContaining([
        'layout-cascade cascade.nodes',
        'layout-cascade cascade.nodes.oxygen',
      ]),
    )
  })

  test('et vedheng må henge på et tegnet trinn som danner substratet', () => {
    expect(
      codes(
        '/layout/glycogenesis.yaml',
        'pendantOf: udp-glucose-pyrophosphorylase',
        'pendantOf: glycogen-synthase',
      ),
    ).toContain('layout-pendant edges.pyrophosphatase.pendantOf')
  })

  test('toCopy er for et trinn med samme hovedstoff på begge sider', () => {
    expect(
      codes(
        '/layout/glycogenesis.yaml',
        '    via: [[-360, 0]]\n',
        '    via: [[-360, 0]]\n    toCopy: true\n',
      ),
    ).toContain('unknown-reference edges.glycogen-synthase.toCopy')
  })

  test('et enzym med former har én aktiv og én inaktiv, én med og én uten fosfat', () => {
    const base = {
      id: 'x',
      name: { nb: 'x', en: 'x' },
      kind: 'enzyme',
      review: { status: 'draft', sources: [{ source: 's' }] },
    }
    const ok = Enzyme.safeParse({
      ...base,
      forms: [
        { label: 'a', phosphorylated: true, active: true },
        { label: 'b', phosphorylated: false, active: false },
      ],
    })
    expect(ok.success).toBe(true)
    const bad = Enzyme.safeParse({
      ...base,
      forms: [
        { label: 'a', phosphorylated: true, active: true },
        { label: 'b', phosphorylated: true, active: false },
      ],
    })
    expect(bad.success).toBe(false)
  })
})
