// «Tilpass» med en moduluke valgt (src/map/fit.ts): hvilke veier som vises sammen når alt
// uken har tegnet ikke får plass i vinduet. Første del bruker oppdiktede bokser. Andre del
// kjører mot den ekte layouten: delområdene og variantene i layout/world.yaml slås sammen
// med veien de hører til.
import { describe, expect, test } from 'vitest'
import { type Box, computeLayout, unionBox } from '../src/derive/layout'
import {
  BLOCK_REACH,
  blockAround,
  blockToFit,
  boxGap,
  type FitPathway,
  fitUnits,
  type FitUnit,
} from '../src/map/fit'
import { loadGraph } from '../src/model/load'

const box = (x: number, y: number, w: number, h: number): Box => ({ x, y, w, h })
const pathway = (id: string, at: Box): FitPathway => ({ id, box: at, parts: [at] })

/** «Får plass» når boksen rundt blokken er høyst så bred og høy. */
const within =
  (w: number, h: number) =>
  (block: readonly FitUnit[]): boolean => {
    const all = unionBox(block.map((unit) => unit.box))
    return all !== null && all.w <= w && all.h <= h
  }

const ids = (block: readonly FitUnit[] | null) => block?.map((unit) => unit.id) ?? null

describe('fitUnits', () => {
  test('et delområde slås sammen med veien det hører til', () => {
    const units = fitUnits(
      [
        pathway('chain', box(0, 0, 100, 50)),
        pathway('chain-part', box(120, 0, 50, 80)),
        pathway('other', box(500, 0, 10, 10)),
      ],
      (id) => (id === 'chain-part' ? 'chain' : undefined),
    )
    expect(units.map((unit) => unit.id)).toEqual(['chain', 'other'])
    expect(units[0].pathways).toEqual(['chain', 'chain-part'])
    expect(units[0].box).toEqual(box(0, 0, 170, 80))
    expect(units[0].parts).toHaveLength(2)
  })

  test('et delområde av et delområde følger med helt opp', () => {
    const parents: Record<string, string> = { leaf: 'branch', branch: 'root' }
    const units = fitUnits(
      [pathway('leaf', box(0, 0, 1, 1)), pathway('root', box(5, 5, 1, 1))],
      (id) => parents[id],
    )
    expect(units).toHaveLength(1)
    expect(units[0].id).toBe('root')
  })

  test('en vei som peker på seg selv eller i ring, henger ikke', () => {
    const units = fitUnits([pathway('a', box(0, 0, 1, 1)), pathway('b', box(5, 5, 1, 1))], (id) =>
      id === 'a' ? 'b' : 'a',
    )
    expect(units.length).toBeGreaterThan(0)
  })

  test('varianter uten at hovedveien selv er med, blir én enhet under hovedveiens id', () => {
    const units = fitUnits(
      [pathway('v1', box(0, 0, 1, 1)), pathway('v2', box(5, 5, 1, 1))],
      () => 'main',
    )
    expect(units).toHaveLength(1)
    expect(units[0].id).toBe('main')
    expect(units[0].pathways).toEqual(['v1', 'v2'])
  })
})

describe('boxGap', () => {
  test('0 når boksene overlapper, ellers korteste avstand', () => {
    expect(boxGap(box(0, 0, 10, 10), box(5, 5, 10, 10))).toBe(0)
    expect(boxGap(box(0, 0, 10, 10), box(40, 0, 10, 10))).toBe(30)
    expect(boxGap(box(0, 0, 10, 10), box(13, 14, 5, 5))).toBe(5)
  })
})

describe('blockAround og blockToFit', () => {
  // En høy vei til venstre (som glukoneogenesen), og tre lave ved siden av hverandre til høyre.
  const units = fitUnits(
    [
      pathway('tall', box(0, 0, 400, 3000)),
      pathway('shuttle', box(450, 1800, 600, 800)),
      pathway('chain', box(1100, 2000, 2200, 600)),
      pathway('far', box(6000, 0, 100, 100)),
    ],
    () => undefined,
  )

  test('blokken vokser til naboene som får plass, og hopper over de som ikke gjør det', () => {
    expect(ids(blockAround(units, 'chain', within(3000, 1000)))).toEqual(['chain', 'shuttle'])
  })

  test('en enhet langt unna er ikke med, selv om den ville fått plass', () => {
    const roomy = within(1e6, 1e6)
    expect(ids(blockAround(units, 'chain', roomy))).toEqual(['chain', 'shuttle', 'tall'])
    expect(boxGap(units[0].box, units[3].box)).toBeGreaterThan(BLOCK_REACH)
    expect(ids(blockAround(units, 'far', roomy))).toEqual(['far'])
  })

  test('null når enheten ikke får plass alene', () => {
    expect(blockAround(units, 'tall', within(3000, 1000))).toBeNull()
    expect(blockAround(units, 'finnes-ikke', within(1e6, 1e6))).toBeNull()
  })

  test('for stor enhet: den største blokken rundt en av naboene', () => {
    expect(ids(blockToFit(units, 'tall', within(3000, 1000)))).toEqual(['shuttle', 'chain'])
  })

  test('blokken kutter aldri sine egne enheter: alt i den får plass samlet', () => {
    const fits = within(3000, 1000)
    for (const unit of units) {
      const block = blockToFit(units, unit.id, fits)
      if (block) expect(fits(block)).toBe(true)
    }
  })

  test('null når verken enheten eller naboene får plass', () => {
    expect(blockToFit(units, 'tall', within(100, 100))).toBeNull()
  })
})

describe('den ekte layouten', () => {
  const { graph } = loadGraph()
  const map = computeLayout(graph)
  const parentOf = (id: string): string | undefined => {
    for (const zone of map.zones) {
      if (zone.pathway !== id) continue
      const parent = zone.within ?? zone.partOf
      if (parent && parent !== id) return parent
    }
    return undefined
  }
  const drawn = [...new Set(map.edges.map((edge) => edge.pathway))]

  test('delene av oksidativ fosforylering og variantene av glukoneogenesen følger veien sin', () => {
    const units = fitUnits(
      drawn.map((id) => pathway(id, box(0, 0, 1, 1))),
      parentOf,
    )
    const unitOf = (id: string) => units.find((unit) => unit.pathways.includes(id))?.id
    for (const id of ['oxphos', 'oxphos-succinate', 'atp-synthesis', 'uncoupling']) {
      expect(unitOf(id), id).toBe('oxphos')
    }
    for (const id of [
      'gluconeogenesis',
      'gluconeogenesis-from-lactate',
      'gluconeogenesis-from-alanine',
      'gluconeogenesis-from-glycerol',
    ]) {
      expect(unitOf(id), id).toBe('gluconeogenesis')
    }
    expect(unitOf('glycerol-3-phosphate-shuttle')).toBe('malate-aspartate-shuttle')
    // Veiene fra moduluke 13 står hver for seg, som før.
    for (const id of ['glycolysis', 'pyruvate-oxidation', 'tca-cycle', 'anaplerosis']) {
      expect(unitOf(id), id).toBe(id)
    }
  })
})
