// Tester for nivået «celle» slik komponentene tegner det (src/map/farView.ts): fremhevingen
// av en vei med moduluke, navnene slått sammen per trinn, skalaen navnene tegnes i, hodet
// på returløpet og fargen bak navnene.
import { describe, expect, test } from 'vitest'
import { computeFar, type FarName, type FarNamePlace } from '../src/derive/far'
import { weekIndex } from '../src/derive/moduleWeeks'
import { computeLayout } from '../src/derive/layout'
import {
  farNameScale,
  farPlaces,
  farState,
  haloAt,
  PLAIN_STATE,
  routeEnd,
} from '../src/map/farView'
import { type RouteEmphasis, routeEmphasis } from '../src/map/week'
import { loadGraph } from '../src/model/load'

const { graph } = loadGraph()
const map = computeLayout(graph)
const far = computeFar(graph, map)

const emphasis = (entries: Record<string, RouteEmphasis>) => new Map(Object.entries(entries))

describe('farState: fremhevingen av en vei og veiene i området den eier', () => {
  test('uten ukevalg og fokus står alt som vanlig', () => {
    expect(farState(['glycolysis'], null, null, map)).toBe(PLAIN_STATE)
  })

  test('området er fremhevet når én av veiene er det, og tonet ned ellers', () => {
    const on = farState(
      ['a', 'b'],
      emphasis({ a: { on: false, flagWeek: null }, b: { on: true, flagWeek: null } }),
      null,
      map,
    )
    expect(on).toEqual({ week: true, flagWeek: null, forced: true, dimmed: false })
    const off = farState(['a'], emphasis({ a: { on: false, flagWeek: null } }), null, map)
    expect(off).toEqual({ week: false, flagWeek: null, forced: false, dimmed: true })
  })

  test('ingen flagg når én fremhevet vei i området er fra den valgte uken', () => {
    // Som matchedWeek for én vei: veien står uten flagg når den hører til den valgte uken.
    const state = farState(
      ['owner', 'inner'],
      emphasis({ owner: { on: true, flagWeek: null }, inner: { on: true, flagWeek: 14 } }),
      null,
      map,
    )
    expect(state.flagWeek).toBeNull()
  })

  test('er alle fra tidligere uker, står den seneste', () => {
    const state = farState(
      ['a', 'b', 'c'],
      emphasis({
        a: { on: true, flagWeek: 13 },
        b: { on: true, flagWeek: 14 },
        c: { on: false, flagWeek: null },
      }),
      null,
      map,
    )
    expect(state.flagWeek).toBe(14)
  })

  test('ekte innhold: ketogenesen med «til og med 15» står uten flagg', () => {
    // Funnet fra kontrollen av steg 2b: acetondannelsen (uke 14) ga «ketogenesen · uke 14».
    const route = far.routes.find((r) => r.pathway === 'ketogenesis')!
    expect(route.members).toContain('acetone-formation')
    const marks = routeEmphasis(weekIndex(graph), { week: 15, mode: 'upto' })
    const own = marks.get('ketogenesis')!
    const state = farState(route.members, marks, null, map)
    expect(state.week).toBe(true)
    expect(state.flagWeek).toBe(own.flagWeek)
  })
})

describe('farPlaces: plasseringene til et navn, slått sammen per trinn', () => {
  const place = (x: number, flagRoom = true): FarNamePlace => ({
    at: { x, y: 0 },
    anchor: 'start',
    dx: 0,
    dy: 0,
    lines: ['navn'],
    font: 11,
    caps: false,
    spacing: 0,
    lineHeight: 13,
    sub: null,
    glyph: null,
    flag: { on: 'name', dy: 0 },
    box: { x: 0, y: -6, w: 30, h: 13 },
    flagBox: { x: 0, y: -6, w: 60, h: 13 },
    flagRoom,
  })
  const name = (places: (FarNamePlace | null)[], lit: (FarNamePlace | null)[]): FarName => ({
    id: 'vei',
    kind: 'rank2',
    text: 'navn',
    sub: null,
    from: 1,
    wanted: 1,
    places,
    lit,
  })

  test('like plasseringer på trinn etter hverandre blir én, de fremhevede kommer til slutt', () => {
    const a = place(100)
    const views = farPlaces(
      name([null, a, place(100), place(200)], [null, null, null, null]),
      () => 'x',
    )
    expect(views.map((v) => [v.place.at.x, v.tiers, v.lit])).toEqual([
      [100, [1, 2], false],
      [200, [3], false],
    ])
    const lit = farPlaces(
      name([null, null, null, a], [null, place(300), place(300), null]),
      () => 'x',
    )
    expect(lit.map((v) => [v.place.at.x, v.tiers, v.lit])).toEqual([
      [100, [3], false],
      [300, [1, 2], true],
    ])
  })

  test('fargen bak navnet regnes fra midten av navnet ved den typiske skalaen', () => {
    const seen: [number, number][] = []
    farPlaces(name([null, place(100), null, null], [null, null, null, null]), (x, y) => {
      seen.push([x, y])
      return 'x'
    })
    expect(seen).toHaveLength(1)
    expect(seen[0][0]).toBeGreaterThan(100)
  })
})

describe('skalaen, hodet og glorien', () => {
  test('farNameScale går i trinn på 2,5 % og følger 1/k', () => {
    for (const k of [0.05, 0.09, 0.11, 0.137, 0.18]) {
      const s = farNameScale(k)
      expect(Math.abs(Math.log(s * k))).toBeLessThanOrEqual(0.0126)
    }
    // Innenfor ett trinn er skalaen den samme.
    expect(farNameScale(0.1)).toBe(farNameScale(0.1002))
  })

  test('routeEnd gir enden og retningen av siste delbane', () => {
    const end = routeEnd('M 0 0 L 10 0 M 0 0 L 0 20')!
    expect(end.x).toBeCloseTo(0)
    expect(end.y).toBeCloseTo(20)
    expect(end.angle).toBeCloseTo(90)
    expect(routeEnd('M 5 5')).toBeNull()
  })

  test('haloAt: blodbåndet har egen farge, ellers rommet punktet står i', () => {
    expect(haloAt(graph, map, far.blood, 1800, 0)).toBe('var(--blood)')
    expect(haloAt(graph, map, far.blood, 4500, 3000)).toContain('--compartment-matrix')
  })
})
