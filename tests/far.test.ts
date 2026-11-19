// Tester for nivået «celle» uten bokser (src/derive/far.ts): fjernlinjene, antydningene,
// hovedlinjen, landemerkene og navneplasseringen, mot den ekte layouten.
import { describe, expect, test } from 'vitest'
import {
  cellLabelBoxes,
  computeFar,
  FAR_TIERS,
  FAR_TYPE,
  type FarName,
  type FarTier,
  mainlineChain,
  worldBox,
} from '../src/derive/far'
import { type Box, boxesOverlap, computeLayout, pathAnchor, pathLength } from '../src/derive/layout'
import { NAME_TIER_LIMITS, NAME_TIER_SCALES, nameTier } from '../src/map/lod'
import { loadGraph } from '../src/model/load'
import { errorsOf, formatProblem } from '../src/model/problem'
import { checkFarMap } from '../src/model/validate'

const { graph, problems } = loadGraph()
const map = computeLayout(graph)
const far = computeFar(graph, map)
const world = graph.layout.world!

const names = (): FarName[] => [
  ...far.routes.flatMap((route) => (route.name ? [route.name] : [])),
  ...far.landmarks.map((landmark) => landmark.name),
]

describe('navnetrinnene', () => {
  test('nameTier følger grensene 0,085, 0,1 og 0,125', () => {
    expect(NAME_TIER_LIMITS).toEqual([0.085, 0.1, 0.125])
    expect(nameTier(0.05)).toBe(0)
    expect(nameTier(0.0849)).toBe(0)
    expect(nameTier(0.085)).toBe(1)
    expect(nameTier(0.1)).toBe(2)
    expect(nameTier(0.125)).toBe(3)
    expect(nameTier(0.18)).toBe(3)
    // Skalaen hvert trinn kontrolleres ved, ligger i trinnet.
    NAME_TIER_SCALES.forEach((k, tier) => expect(nameTier(k)).toBe(tier))
  })
})

describe('dataene for nivået «celle» (layout/world.yaml)', () => {
  test('innholdet laster uten feil', () => {
    expect(errorsOf(problems).map(formatProblem)).toEqual([])
  })

  test('hvert område har familie og rang, og familien står under families', () => {
    expect(world.families).toBeDefined()
    for (const zone of world.zones) {
      expect(zone.family, zone.pathway).toBeDefined()
      expect(zone.rank, zone.pathway).toBeDefined()
      expect(world.families?.[zone.family!], zone.pathway).toBeDefined()
    }
  })

  test('et område uten familie eller rang er en feil når families finnes', () => {
    const zones = world.zones.map((zone, i) =>
      i === 0 ? { ...zone, family: undefined, rank: undefined } : zone,
    )
    const broken = { ...graph, layout: { ...graph.layout, world: { ...world, zones } } }
    const paths = checkFarMap(broken).map((p) => p.path)
    expect(paths).toEqual(['zones[0].family', 'zones[0].rank'])
    // Uten families-blokken (eldre kart og testkart) kreves ikke feltene.
    const old = {
      ...graph,
      layout: { ...graph.layout, world: { ...world, zones, families: undefined } },
    }
    expect(checkFarMap(old)).toEqual([])
  })

  test('et landemerke som ikke er en stasjon, må ha at', () => {
    const landmarks = { ...world.landmarks, 'citrate@cytosol': { minor: false, from: 0 as const } }
    const broken = { ...graph, layout: { ...graph.layout, world: { ...world, landmarks } } }
    expect(checkFarMap(broken).map((p) => p.message)).toEqual([
      '«citrate@cytosol» er ingen stasjon på kartet: oppgi at',
    ])
  })

  test('hovedlinjen henger sammen fra glukose i blodet til ATP når etappene tas med', () => {
    expect(far.mainline).toEqual([
      'glut',
      'glycolysis',
      'pyruvate-oxidation',
      'tca-cycle',
      'carriers',
      'oxphos',
      'atp-out',
    ])
    expect(far.landmarks.find((l) => l.role === 'start')?.key).toBe('glucose@blood')
    expect(far.landmarks.find((l) => l.role === 'goal')?.key).toBe('atp@cytosol')
    // Uten etappene henger den ikke sammen: glukose i blodet og ATP er bare stasjoner der.
    expect(mainlineChain(map, { ...far, links: [] })).toEqual([])
  })

  test('de to nye stasjonene ligger i blodbåndet og i cytosol, og tilpasningsboksen tar med båndet', () => {
    const blood = far.landmarks.find((l) => l.key === 'glucose@blood')!
    expect(far.blood).not.toBeNull()
    expect(blood.y).toBeGreaterThan(far.blood![0])
    expect(blood.y).toBeLessThan(far.blood![1])
    expect(far.fit).toEqual({ x: 0, y: -175, w: 7200, h: 5700 })
    expect(far.fit!.y).toBeLessThan(blood.y)
    const atp = far.landmarks.find((l) => l.key === 'atp@cytosol')!
    const omm = world.compartments.omm!.rect!
    expect(atp.y).toBeLessThan(omm[1])
  })

  test('etappeteksten kommer fra innholdet, og ATP ut har ingen tekst', () => {
    const text = new Map(far.links.map((link) => [link.id, link.text]))
    expect(text.get('carriers')).toBe(graph.pathways.get('oxphos')?.inflow)
    expect(text.get('carriers')).toBeTruthy()
    expect(text.get('atp-out')).toBeNull()
    expect(text.get('glut')).toBeNull()
  })
})

describe('fjernlinjene og antydningene', () => {
  test('ingen feil i utledningen', () => {
    expect(far.problems).toEqual([])
  })

  test('hver tegnet vei har en fjernlinje som kan leses', () => {
    const drawn = far.routes.filter((route) => route.status === 'drawn')
    expect(drawn.length).toBeGreaterThan(10)
    for (const route of drawn) {
      expect(route.d, route.pathway).not.toBe('')
      for (const part of route.d.split(/(?=M)/)) {
        expect(pathLength(part.trim()), route.pathway).toBeGreaterThan(0)
      }
    }
  })

  test('hver vei med område som ikke er tegnet, har en antydning som starter i en stasjon', () => {
    const planned = far.routes.filter((route) => route.status === 'planned')
    expect(planned.length).toBeGreaterThan(5)
    for (const route of planned) {
      expect(route.hint, route.pathway).not.toBeNull()
      const node = map.nodes.get(route.hint!.from)
      expect(node, route.pathway).toBeDefined()
      expect(route.hint!.start, route.pathway).toEqual({ x: node!.x, y: node!.y })
    }
  })

  test('veier i samme område har én linje og ett navn (eieren)', () => {
    const owners = far.routes.map((route) => route.pathway)
    for (const inner of ['glycogenesis', 'pentose-phosphate-oxidative-phase', 'atp-synthesis']) {
      expect(owners, inner).not.toContain(inner)
    }
    expect(far.routes.find((r) => r.pathway === 'glycogenolysis')?.members).toEqual(
      expect.arrayContaining(['glycogenesis', 'glycogen-debranching', 'glycogenolysis-liver']),
    )
    expect(far.routes.find((r) => r.pathway === 'oxphos')?.members).toEqual(
      expect.arrayContaining(['oxphos-succinate', 'atp-synthesis', 'uncoupling']),
    )
  })
})

describe('navneplasseringen', () => {
  test('alle navn fikk plass', () => {
    expect(far.conflicts).toEqual([])
  })

  test('en sidevei tegnes fra det samme trinnet som navnet vises på, hovedlinjen alltid', () => {
    for (const route of far.routes) {
      if (route.mainline) expect(route.from, route.pathway).toBe(0)
      else expect(route.from, route.pathway).toBe(route.name?.from)
    }
  })

  test('et navn som vises på ett trinn, vises på alle trinnene over', () => {
    for (const name of names()) {
      FAR_TIERS.forEach((tier) => {
        expect(name.places[tier] !== null, `${name.id} på trinn ${tier}`).toBe(tier >= name.from)
      })
    }
  })

  test('ingen veinavn, landemerkenavn eller kompartmentnavn overlapper, heller ikke med ukeflagg', () => {
    for (const tier of FAR_TIERS) {
      const k = NAME_TIER_SCALES[tier]
      const shown = names().flatMap((name) => {
        const place = name.places[tier]
        return place ? [{ id: name.id, box: worldBox(place, place.flagBox, k) }] : []
      })
      const labels = cellLabelBoxes(graph, map, k).map((o) => ({ id: o.label, box: o.box }))
      const all: { id: string; box: Box }[] = [...shown, ...labels]
      for (let i = 0; i < shown.length; i++) {
        for (let j = i + 1; j < all.length; j++) {
          expect(
            boxesOverlap(all[i].box, all[j].box),
            `trinn ${tier}: ${all[i].id} og ${all[j].id}`,
          ).toBe(false)
        }
      }
    }
  })

  test('boksen med ukeflagg rommer boksen uten', () => {
    for (const name of names()) {
      for (const place of name.places) {
        if (!place) continue
        const e = 1e-9
        expect(place.flagBox.x).toBeLessThanOrEqual(place.box.x + e)
        expect(place.flagBox.y).toBeLessThanOrEqual(place.box.y + e)
        expect(place.flagBox.x + place.flagBox.w).toBeGreaterThanOrEqual(
          place.box.x + place.box.w - e,
        )
        expect(place.flagBox.y + place.flagBox.h).toBeGreaterThanOrEqual(
          place.box.y + place.box.h - e,
        )
      }
    }
  })

  test('ingen navn står på en linje som tegnes på samme trinn', () => {
    for (const tier of FAR_TIERS) {
      const k = NAME_TIER_SCALES[tier]
      const lines = far.routes.filter((r) => r.status === 'drawn' && r.from <= tier)
      for (const name of names()) {
        const place = name.places[tier]
        if (!place) continue
        const box = worldBox(place, place.flagBox, k)
        for (const route of lines) {
          for (const part of route.d.split(/(?=M)/)) {
            const d = part.trim()
            const length = pathLength(d)
            for (let s = 0; s <= length; s += 20) {
              const p = pathAnchor(d, s)
              const half = FAR_TYPE.line / k
              const hit = boxesOverlap(box, {
                x: p.x - half,
                y: p.y - half,
                w: 2 * half,
                h: 2 * half,
              })
              expect(hit, `trinn ${tier}: ${name.id} på linjen ${route.pathway}`).toBe(false)
            }
          }
        }
      }
    }
  })

  test('på telefonen (trinn 0) står bare hovedlinjen, hovedveiene og landemerkene igjen', () => {
    const t0: FarTier = 0
    for (const route of far.routes) {
      if (route.from === t0) expect(route.mainline, route.pathway).toBe(true)
      if (route.name?.places[t0]) expect(route.name.kind, route.pathway).toBe('rank1')
    }
    const routeNames = far.routes.filter((r) => r.name?.places[t0]).map((r) => r.pathway)
    expect(routeNames.length).toBeGreaterThan(0)
    expect(routeNames.length).toBeLessThanOrEqual(3)
    const dots = far.landmarks.filter((l) => l.from === t0)
    expect(dots.length).toBeLessThanOrEqual(5)
    // Start og mål har navn også på telefonen, med kortnavnet.
    for (const key of ['glucose@blood', 'atp@cytosol']) {
      const place = far.landmarks.find((l) => l.key === key)?.name.places[t0]
      expect(place, key).not.toBeNull()
    }
    expect(far.landmarks.find((l) => l.key === 'atp@cytosol')?.name.places[t0]?.lines).toEqual([
      'ATP',
    ])
  })

  test('undertittelen under rang 1 kommer fra innholdet og vises fra trinn 2', () => {
    const glycolysis = far.routes.find((r) => r.pathway === 'glycolysis')!.name!
    expect(glycolysis.sub).toBe('glukose → 2 pyruvat')
    expect(glycolysis.places[1]?.sub ?? null).toBeNull()
    expect(glycolysis.places[2]?.sub?.text).toBe('glukose → 2 pyruvat')
    const oxphos = far.routes.find((r) => r.pathway === 'oxphos')!.name!
    expect(oxphos.sub).toBe(graph.pathways.get('oxphos')?.tagline)
  })
})
