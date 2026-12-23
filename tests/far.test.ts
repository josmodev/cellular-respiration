// Tester for nivået «celle» uten bokser (src/derive/far.ts): fjernlinjene, antydningene,
// hovedlinjen, landemerkene og navneplasseringen, mot den ekte layouten.
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import {
  ART_TIERS,
  artObstacles,
  cellLabelBoxes,
  computeFar,
  FAR_TIERS,
  FAR_TYPE,
  type FarName,
  type FarTier,
  mainlineChain,
  membraneObstacles,
  takenBox,
  worldBox,
} from '../src/derive/far'
import { type Box, boxesOverlap, computeLayout, pathAnchor, pathLength } from '../src/derive/layout'
import {
  NAME_TIER_CHECKS,
  NAME_TIER_LIMITS,
  NAME_TIER_SCALES,
  nameTier,
  PHONE_MIN_K,
} from '../src/map/lod'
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

  test('hvert trinn kontrolleres ved nedre grense, typisk skala og øvre grense', () => {
    const floors = NAME_TIER_CHECKS.map((checks) => checks[0])
    expect(floors).toEqual([PHONE_MIN_K, ...NAME_TIER_LIMITS])
    NAME_TIER_CHECKS.forEach((checks, tier) => {
      expect(checks).toContain(NAME_TIER_SCALES[tier])
      for (const k of checks) expect(nameTier(k), `skala ${k}`).toBe(tier)
    })
    // Telefonen: hele cellen i et vindu som er 390 piksler bredt, med 10 piksler luft.
    expect((390 - 20) / far.fitNarrow!.w).toBeGreaterThanOrEqual(PHONE_MIN_K)
  })
})

describe('dataene for nivået «celle» (layout/world.yaml)', () => {
  test('innholdet laster uten feil', () => {
    expect(errorsOf(problems).map(formatProblem)).toEqual([])
  })

  test('et delområde har samme familie som veien det hører til', () => {
    const familyOf = new Map(
      world.zones.filter((z) => !z.within && !z.partOf).map((z) => [z.pathway, z.family]),
    )
    for (const zone of world.zones) {
      const owner = zone.within ?? zone.partOf
      if (!owner || owner === zone.pathway) continue
      expect(zone.family, `${zone.pathway} (hører til ${owner})`).toBe(familyOf.get(owner))
    }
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
    // Sitrat i cytosol er en stasjon siden fettsyresyntesen ble tegnet (moduluke 15).
    const landmarks = { ...world.landmarks, 'citrate@er-lumen': { minor: false, from: 0 as const } }
    const broken = { ...graph, layout: { ...graph.layout, world: { ...world, landmarks } } }
    expect(checkFarMap(broken).map((p) => p.message)).toEqual([
      '«citrate@er-lumen» er ingen stasjon på kartet: oppgi at',
    ])
  })

  test('hovedlinjen henger sammen fra glukose i blodet til ATP når etappene tas med', () => {
    // Glukoseopptaket (GLUT) er et tegnet trinn: etappen glut går fra blodet til glukose i
    // ekstracellulærvæsken, og membrantransporten tar den inn til glykolysen.
    expect(far.mainline).toEqual([
      'glut',
      'membrane-transport',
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
    expect(far.fit).toEqual({ x: -3800, y: -175, w: 11000, h: 6500 })
    expect(far.fitNarrow).toEqual({ x: 0, y: -175, w: 7200, h: 6500 })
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
    // Moduluke 15: aminosyrene, ureasyklusen og lipidene er tegnet. Igjen står galaktose,
    // fruktose, 2,3-BPG og hemsyntesen.
    const planned = far.routes.filter((route) => route.status === 'planned')
    expect(planned.map((route) => route.pathway).sort()).toEqual([
      '2-3-bpg-shunt',
      'fructose-metabolism',
      'galactose-metabolism',
      'heme-synthesis',
    ])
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

/** Alle skalaene et trinn kontrolleres ved: grensene og den typiske skalaen. */
const scalesOf = (tier: FarTier) => NAME_TIER_CHECKS[tier]

/** Navnene som vises på et trinn, med plassene til de fremhevede veiene når `lit` er sann. */
const shownAt = (tier: FarTier, k: number, lit: boolean) =>
  names().flatMap((name) => {
    const place = name.places[tier] ?? (lit ? (name.lit[tier] ?? null) : null)
    return place ? [{ id: name.id, box: worldBox(place, takenBox(place), k) }] : []
  })

/** Ingen av `shown` overlapper hverandre eller kompartmentnavnene ved skala k. */
const expectApart = (tier: FarTier, k: number, shown: { id: string; box: Box }[]) => {
  const labels = cellLabelBoxes(graph, map, k).map((o) => ({ id: o.label, box: o.box }))
  const all: { id: string; box: Box }[] = [...shown, ...labels]
  for (let i = 0; i < shown.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      expect(
        boxesOverlap(all[i].box, all[j].box),
        `trinn ${tier}, skala ${k}: ${all[i].id} og ${all[j].id}`,
      ).toBe(false)
    }
  }
}

/** Punktene langs en linje, hvert 20. verdensenhet. */
const pointsOf = (d: string) =>
  d.split(/(?=M)/).flatMap((part) => {
    const path = part.trim()
    if (path === '') return []
    const length = pathLength(path)
    const out: { x: number; y: number }[] = []
    for (let s = 0; s <= length; s += 20) out.push(pathAnchor(path, s))
    return out
  })
const routePoints = new Map(far.routes.map((r) => [r.pathway, pointsOf(r.d)]))

/** Ingen av navnene står på en av linjene ved skala k. */
const expectOffLines = (
  tier: FarTier,
  k: number,
  shown: { id: string; box: Box }[],
  lines: readonly { pathway: string }[],
) => {
  const half = FAR_TYPE.line / k
  for (const { id, box } of shown) {
    for (const route of lines) {
      // Én påstand per linje: en påstand per punkt gjorde testen treg da linjene ble flere.
      const hit = (routePoints.get(route.pathway) ?? []).some((p) =>
        boxesOverlap(box, { x: p.x - half, y: p.y - half, w: 2 * half, h: 2 * half }),
      )
      expect(hit, `trinn ${tier}, skala ${k}: ${id} på linjen ${route.pathway}`).toBe(false)
    }
  }
}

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
      for (const k of scalesOf(tier)) expectApart(tier, k, shownAt(tier, k, false))
    }
  })

  test('heller ikke på grensene mellom trinnene og på den minste telefonen', () => {
    // Navnene har fast størrelse på skjermen og tar mest plass i verden på nedre grense.
    const edges: [FarTier, number][] = [
      [0, PHONE_MIN_K],
      [0, NAME_TIER_LIMITS[0] - 1e-4],
      [1, NAME_TIER_LIMITS[0]],
      [1, NAME_TIER_LIMITS[1] - 1e-4],
      [2, NAME_TIER_LIMITS[1]],
      [2, NAME_TIER_LIMITS[2] - 1e-4],
      [3, NAME_TIER_LIMITS[2]],
    ]
    for (const [tier, k] of edges) {
      expect(nameTier(k)).toBe(tier)
      expectApart(tier, k, shownAt(tier, k, false))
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
      const lines = far.routes.filter((r) => r.status === 'drawn' && r.from <= tier)
      for (const k of scalesOf(tier)) expectOffLines(tier, k, shownAt(tier, k, false), lines)
    }
  })

  test('navn går utenom linjene som bare tegnes når en vei er fremhevet, med få kjente unntak', () => {
    // En fremhevet vei tegnes på alle trinn. Navnene går utenom de linjene der det finnes en
    // ledig plass. Unntakene under er der det ikke gjør det. Listen skal ikke vokse.
    const drawn = far.routes.filter((r) => r.status === 'drawn')
    const onLine = new Set<string>()
    for (const tier of FAR_TIERS) {
      for (const k of scalesOf(tier)) {
        const half = FAR_TYPE.line / k
        for (const { id, box } of shownAt(tier, k, false)) {
          for (const route of drawn) {
            const hit = (routePoints.get(route.pathway) ?? []).some((p) =>
              boxesOverlap(box, { x: p.x - half, y: p.y - half, w: 2 * half, h: 2 * half }),
            )
            if (hit) onLine.add(`trinn ${tier}: ${id} på ${route.pathway}`)
          }
        }
      }
    }
    // Glukose-6-fosfat står under linjen (label: SW i world.yaml), så antydningen til
    // galaktosen kan gå opp fra glukose-1-fosfat uten å krysse navnet. Linjen til
    // F2,6BP-reguleringen tegnes der bare når den er fremhevet på trinn 1 og 2.
    // Pyruvatoksidasjon står under pyruvat på trinn 1 som på trinn 2: mellom pyruvat og den
    // ytre membranen er det ikke plass når navnet er stort i verden, og membranene er en
    // hard grense for alle navn (se «navnene og membranene»).
    // Moduluke 18: på telefonen går navnet på sitronsyresyklusen ned til raden med mitokondrielt
    // DNA, som bare tegnes der når den er fremhevet.
    expect([...onLine].sort()).toEqual([
      'trinn 0: oxphos på pentose-phosphate-pathway',
      'trinn 0: tca-cycle på mitochondrial-gene-expression',
      'trinn 1: acetyl-coa på anaplerosis',
      'trinn 1: glucose-6-phosphate på f26bp-regulation',
      'trinn 1: pyruvate-oxidation på anaerobic-glycolysis',
      'trinn 2: acetyl-coa på anaplerosis',
      'trinn 2: glucose-6-phosphate på f26bp-regulation',
      'trinn 2: pyruvate-oxidation på anaerobic-glycolysis',
    ])
  })

  test('på telefonen (trinn 0) står bare hovedlinjen, hovedveiene og landemerkene igjen', () => {
    const t0: FarTier = 0
    for (const route of far.routes) {
      if (route.from === t0) expect(route.mainline, route.pathway).toBe(true)
      if (route.name?.places[t0]) expect(route.name.kind, route.pathway).toBe('rank1')
    }
    // Det studenten har godkjent: tre veinavn (hovedveiene) og fem landemerker.
    const routeNames = far.routes.filter((r) => r.name?.places[t0]).map((r) => r.pathway)
    expect(routeNames.sort()).toEqual(['glycolysis', 'oxphos', 'tca-cycle'])
    const dots = far.landmarks.filter((l) => l.from === t0)
    expect(dots).toHaveLength(5)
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

  test('ingen kompartmentnavn eller organellnavn står på en linje, en etappe eller en antydning', () => {
    // En fremhevet vei tegnes på alle trinn, så alle linjene og antydningene regnes med.
    const strokes = [
      ...far.routes.map((r) => ({
        id: `linjen ${r.pathway}`,
        points: routePoints.get(r.pathway)!,
      })),
      ...far.routes.flatMap((r) =>
        r.hint ? [{ id: `antydningen ${r.pathway}`, points: pointsOf(r.hint.d) }] : [],
      ),
      ...far.links.map((l) => ({ id: `etappen ${l.id}`, points: pointsOf(l.d) })),
    ]
    for (const tier of FAR_TIERS) {
      for (const k of scalesOf(tier)) {
        const half = FAR_TYPE.line / k
        for (const label of cellLabelBoxes(graph, map, k, tier)) {
          for (const stroke of strokes) {
            const hit = stroke.points.some((p) =>
              boxesOverlap(label.box, { x: p.x - half, y: p.y - half, w: 2 * half, h: 2 * half }),
            )
            expect(hit, `trinn ${tier}, skala ${k}: ${label.label} på ${stroke.id}`).toBe(false)
          }
        }
      }
    }
  })

  test('ingen navn står oppå ER-et eller de andre store organellene (ART_TIERS)', () => {
    const art = artObstacles(graph)
    expect(art.length).toBeGreaterThan(100)
    // På telefonen (trinn 0) tegnes ikke rørene med hideOnPhone (layout/cell.yaml).
    const phone = artObstacles(graph, true)
    expect(phone.length).toBeLessThan(art.length)
    for (const tier of ART_TIERS) {
      for (const k of scalesOf(tier)) {
        for (const shown of shownAt(tier, k, true)) {
          for (const o of tier === 0 ? phone : art) {
            expect(
              boxesOverlap(shown.box, o.box),
              `trinn ${tier}, skala ${k}: ${shown.id} på ${o.label}`,
            ).toBe(false)
          }
        }
      }
    }
  })

  test('hovedveinavnet står klar av det glatte ER-et ved 1280 × 720 og 1440 × 900', () => {
    // Funnet fra kontrollen av steg 2b: navnet på oksidativ fosforylering sto oppå ER-et.
    const oxphos = far.routes.find((r) => r.pathway === 'oxphos')!.name!
    for (const tier of [2, 3] as const) expect(oxphos.places[tier]).not.toBeNull()
    expect(ART_TIERS).toEqual(expect.arrayContaining([0, 2, 3]))
  })

  test('de minst viktige kompartmentnavnene viker på de små trinnene', () => {
    // ER-lumen står først fra nivået «vei».
    expect(world.compartments['er-lumen']?.nameFrom).toBe('mid')
    for (const tier of FAR_TIERS) {
      const labels = cellLabelBoxes(graph, map, NAME_TIER_SCALES[tier], tier).map((o) => o.label)
      expect(labels).not.toContain('kompartment er-lumen')
      expect(labels).toContain('kompartment cytosol')
    }
  })
})

describe('en fremhevet vei (moduluke eller fokus) får navnet sitt fra trinn 1', () => {
  test('plassen finnes bare der navnet ellers ikke vises, og aldri på trinn 0', () => {
    for (const name of names()) {
      expect(name.lit[0] ?? null, name.id).toBeNull()
      FAR_TIERS.forEach((tier) => {
        if (name.places[tier])
          expect(name.lit[tier] ?? null, `${name.id} på trinn ${tier}`).toBeNull()
      })
      if (name.kind === 'landmark') expect(name.lit.every((p) => p === null)).toBe(true)
    }
  })

  test('hver vei med navn har et navn på trinn 1, 2 og 3 når den er fremhevet', () => {
    // INTEGRATION.md §2: en fremhevet vei tegnes på alle trinn og får navnet fra trinn 1.
    // Ingen bånd uten navn.
    for (const route of far.routes) {
      if (!route.name) continue
      for (const tier of [1, 2, 3] as const) {
        // Hemsyntesen hører ikke til noen moduluke og kan ikke få fokus. Plassen den hadde på
        // trinn 1, brukes av mitokondrielt DNA (moduluke 18).
        if (route.pathway === 'heme-synthesis' && tier === 1) continue
        const place = route.name.places[tier] ?? route.name.lit[tier]
        expect(place, `${route.pathway} på trinn ${tier}`).not.toBeNull()
      }
    }
    // De fleste har også plass til ukeflagget.
    const withFlag = far.routes.filter((r) => r.name?.lit.some((p) => p?.flagRoom)).length
    expect(withFlag).toBeGreaterThan(5)
  })

  test('de vanlige plassene er alltid kontrollert med ukeflagget', () => {
    for (const name of names()) {
      for (const place of name.places) if (place) expect(place.flagRoom, name.id).toBe(true)
    }
  })

  test('plassene overlapper ikke navnene som vises, hverandre eller kompartmentnavnene', () => {
    for (const tier of FAR_TIERS) {
      for (const k of scalesOf(tier)) expectApart(tier, k, shownAt(tier, k, true))
    }
  })

  test('plassene står ikke på noen tegnet linje: en fremhevet vei tegnes på alle trinn', () => {
    const drawn = far.routes.filter((r) => r.status === 'drawn')
    for (const tier of FAR_TIERS) {
      for (const k of scalesOf(tier)) {
        const lit = names().flatMap((name) => {
          const place = name.places[tier] ? null : (name.lit[tier] ?? null)
          return place ? [{ id: name.id, box: worldBox(place, takenBox(place), k) }] : []
        })
        expectOffLines(tier, k, lit, drawn)
      }
    }
  })
})

describe('ukeflagget med «til og med» (steg 3, rest a)', () => {
  // Et fremhevet navn uten flagg leses som den valgte uken. Plassene til fremhevede veier har
  // derfor alltid plass til flagget: etter navnet, på en egen linje under, eller kort («· 13»).
  test('på trinn 2 og 3 (1280 × 720 og 1440 × 900) har hver plass plass til flagget', () => {
    for (const name of names()) {
      for (const tier of [2, 3] as const) {
        const place = name.places[tier] ?? name.lit[tier]
        if (place) expect(place.flagRoom, `${name.id} på trinn ${tier}`).toBe(true)
      }
    }
  })

  test('på trinn 1 (små vinduer) mangler bare én, og der står flagget likevel under navnet', () => {
    // NADH-skytlene i hjørnet nordvest for mitokondriet: flagget står under navnet uten at
    // plassen er kontrollert med det. Listen skal ikke vokse.
    const without = names()
      .filter((name) => name.lit[1] && !name.lit[1].flagRoom)
      .map((name) => name.id)
    expect(without.sort()).toEqual(['malate-aspartate-shuttle'])
    for (const id of without) {
      const place = names().find((name) => name.id === id)!.lit[1]!
      expect(place.flag.on).toBe('line')
    }
  })

  test('anaerob glykolyse og anaplerosen ved 1280 × 720 har flagg (funnet i steg 2b)', () => {
    for (const id of ['anaerobic-glycolysis', 'anaplerosis']) {
      const name = far.routes.find((r) => r.pathway === id)!.name!
      const place = name.places[2] ?? name.lit[2]
      expect(place, id).not.toBeNull()
      expect(place!.flagRoom, id).toBe(true)
    }
  })

  test('flagget vises alltid når veien har et (ingen fremhevet vei uten flagg)', () => {
    const text = readFileSync(new URL('../src/map/FarNameText.svelte', import.meta.url), 'utf8')
    expect(text).toContain('const week = $derived(flag)')
    expect(text).not.toMatch(/flagRoom \? flag/)
  })

  test('boksen med flagget rommer flagget i den formen det står i', () => {
    for (const name of names()) {
      for (const place of [...name.places, ...name.lit]) {
        if (!place || !place.flagRoom || name.kind === 'landmark') continue
        if (place.flag.on === 'line') {
          // Flagget under navnet: på en egen linje, eller i stedet for undertittelen (rang 1).
          expect(place.flagBox.h, name.id).toBeGreaterThanOrEqual(place.box.h)
          expect(place.flag.dy).toBeGreaterThan(place.dy)
        } else {
          expect(place.flagBox.w, name.id).toBeGreaterThan(place.box.w)
        }
      }
    }
  })
})

describe('navnene og membranene (steg 3, rest e)', () => {
  const membranes = membraneObstacles(graph)
  /** Navnene (uten flagg) som krysser en membran ved skala k. */
  const crossing = (k: number) => {
    const tier = nameTier(k)
    const out = new Set<string>()
    for (const name of names()) {
      const place = name.places[tier]
      if (!place) continue
      const box = worldBox(place, place.box, k)
      for (const o of membranes) {
        if (boxesOverlap(o.box, box)) out.add(`${name.id} × ${o.label}`)
      }
    }
    return [...out].sort()
  }

  test('cellemembranen, den ytre membranen og omrisset av matriks er med', () => {
    const labels = new Set(membranes.map((o) => o.label))
    expect([...labels].sort()).toEqual([
      'membranen cellemembranen',
      'membranen matriks',
      'membranen mitokondriet',
    ])
  })

  test('telefonen: ingen navn stikker ut over cellemembranen (GLYKOLYSEN ved vestveggen)', () => {
    // Hele cellen på en telefon som er 390 piksler bred.
    const k = (390 - 20) / far.fitNarrow!.w
    expect(crossing(k)).toEqual([])
    expect(crossing(PHONE_MIN_K)).toEqual([])
    const glycolysis = far.routes.find((r) => r.pathway === 'glycolysis')!.name!.places[0]!
    expect(glycolysis.lines).toHaveLength(1)
  })

  test('1280 × 720 og 1440 × 900: bare navnet på oksidativ fosforylering, i intermembranrommet', () => {
    // Navnet står håndsatt i intermembranrommet over kjeden (world.yaml). Rommet er smalere
    // enn navnet med glorie, så det berører den ytre membranen. Alle andre går klar.
    for (const k of [0.106, NAME_TIER_SCALES[2], 0.1315, NAME_TIER_SCALES[3]]) {
      expect(crossing(k), `skala ${k}`).toEqual(['oxphos × membranen mitokondriet'])
    }
  })

  test('på alle skalaene trinnene sjekkes ved, også de fremhevede plassene: bare overMembrane', () => {
    // Også håndsatte plasser og valgte sider går klar av membranene. Unntaket står i
    // world.yaml (overMembrane) med en begrunnelse: oksidativ fosforylering på trinn 2 og 3.
    const allowed = new Set(['oxphos'])
    for (const tier of FAR_TIERS) {
      for (const k of NAME_TIER_CHECKS[tier]) {
        for (const name of names()) {
          for (const place of [name.places[tier], name.lit[tier]]) {
            if (!place) continue
            const box = worldBox(place, place.box, k)
            const hit = membranes.find((o) => boxesOverlap(o.box, box))
            if (hit && allowed.has(name.id) && tier >= 2) continue
            expect(hit?.label, `${name.id} på trinn ${tier}, skala ${k}`).toBeUndefined()
          }
        }
      }
    }
    const zone = world.zones.find((z) => z.pathway === 'oxphos')!
    expect(zone.name?.overMembrane).toBe(true)
    const others = world.zones.filter((z) => z.pathway !== 'oxphos')
    for (const z of others) expect(z.name?.overMembrane, z.pathway).toBeUndefined()
  })

  test('organellnavnene i celletegningen står ikke på cellemembranen (GOLGI-APPARATET)', () => {
    // Navnene i layout/cell.yaml er håndsatt i verden, men tegnes i fast skjermstørrelse, så de
    // vokser i verden når kartet er lite. Kontrollert på alle skalaene trinnene sjekkes ved.
    const wall = membranes.filter((o) => o.label.endsWith('cellemembranen'))
    const scales = [...new Set([...NAME_TIER_CHECKS.flat(), 0.106, 0.1315, 0.175])]
    for (const k of scales) {
      for (const label of cellLabelBoxes(graph, map, k)) {
        if (!label.label.startsWith('cellenavn')) continue
        const hit = wall.find((o) => boxesOverlap(o.box, label.box))
        expect(hit, `${label.label} ved skala ${k}`).toBeUndefined()
      }
    }
  })

  test('ketogenesen og membrantransporten går klar av membranene (funnet i steg 2b)', () => {
    for (const k of [0.106, 0.1315]) {
      const tier = nameTier(k)
      for (const id of ['ketogenesis', 'membrane-transport']) {
        const place = far.routes.find((r) => r.pathway === id)!.name!.places[tier]!
        const box = worldBox(place, place.box, k)
        const hit = membranes.find((o) => boxesOverlap(o.box, box))
        expect(hit?.label, `${id} ved skala ${k}`).toBeUndefined()
      }
    }
    // Membrantransporten står i ekstracellulærrommet, over cellen.
    const transport = far.routes.find((r) => r.pathway === 'membrane-transport')!.name!.places[3]!
    expect(worldBox(transport, transport.box, 0.1315).y + transport.box.h / 0.1315).toBeLessThan(
      Math.min(
        ...membranes
          .filter((o) => o.label.endsWith('cellemembranen'))
          .map((o) => o.box.y + o.box.h),
      ),
    )
  })
})

describe('fjernlinjene for ketogenesen og β-oksidasjonen (steg 3, rest f)', () => {
  /** Største retningsendring mellom to punkter 20 verdensenheter fra hverandre (grader). */
  const sharpest = (d: string) => {
    let max = 0
    for (const part of d.split(/(?=M)/)) {
      const path = part.trim()
      if (path === '') continue
      const length = pathLength(path)
      let previous: number | null = null
      for (let s = 0; s <= length; s += 20) {
        const angle = pathAnchor(path, s).angle
        if (previous !== null) {
          const turn = Math.abs(angle - previous) % 360
          max = Math.max(max, Math.min(turn, 360 - turn))
        }
        previous = angle
      }
    }
    return max
  }

  test('ketogenesen går ut fra acetyl-CoA, der den grener av, uten skarpe hjørner', () => {
    const route = far.routes.find((r) => r.pathway === 'ketogenesis')!
    const acetyl = map.nodes.get('acetyl-coa')!
    expect(pathAnchor(route.d, 0)).toMatchObject({ x: acetyl.x, y: acetyl.y })
    expect(route.d.split(/(?=M)/).filter((p) => p.trim()).length).toBe(1)
    expect(sharpest(route.d)).toBeLessThan(45)
  })

  test('β-oksidasjonen går fra fettsyren i cytosol til acyl-CoA i matriks, uten trappetrinn', () => {
    const route = far.routes.find((r) => r.pathway === 'beta-oxidation')!
    const start = map.nodes.get('fatty-acid')!
    const end = map.nodes.get('fatty-acyl-coa@matrix')!
    expect(pathAnchor(route.d, 0)).toMatchObject({ x: start.x, y: start.y })
    const last = pathAnchor(route.d, pathLength(route.d))
    expect(Math.hypot(last.x - end.x, last.y - end.y)).toBeLessThan(1)
    expect(sharpest(route.d)).toBeLessThan(45)
  })
})

describe('antydningen for galaktosen (steg 3, rest g)', () => {
  test('går fra glukose-1-fosfat i glykogenområdet, der galaktosen kommer inn', () => {
    // Sammendraget av forelesningen i moduluke 13: galaktosen kommer inn som glukose-1-fosfat.
    const route = far.routes.find((r) => r.pathway === 'galactose-metabolism')!
    expect(route.status).toBe('planned')
    expect(route.hint?.from).toBe('glucose-1-phosphate')
    const g1p = map.nodes.get('glucose-1-phosphate')!
    expect(route.hint?.start).toEqual({ x: g1p.x, y: g1p.y })
    // Navnet vises fra 1280 × 720, og antydningen krysser ikke navnet på glukose-6-fosfat
    // (det står under linjen).
    expect(route.name?.from).toBe(2)
    const g6p = far.landmarks.find((l) => l.key === 'glucose-6-phosphate')!.name
    for (const tier of [2, 3] as const) {
      const k = NAME_TIER_SCALES[tier]
      const box = worldBox(g6p.places[tier]!, g6p.places[tier]!.box, k)
      for (const p of pointsOf(route.hint!.d)) {
        const inside = p.x > box.x && p.x < box.x + box.w && p.y > box.y && p.y < box.y + box.h
        expect(inside, `trinn ${tier}`).toBe(false)
      }
    }
  })
})
