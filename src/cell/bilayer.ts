// Det dobbelte lipidlaget på innerste zoomnivå.
//
// Lipidene regnes ut én gang (noen titusen punkter) og legges i fliser på tile × tile
// verdensenheter. En flis blir til tre <path> først når den kommer inn i synsfeltet:
// alle haler i ett path, alle hoder i to (kant og fyll). Antall DOM-elementer følger
// altså synsfeltet, ikke antall lipider. Komponenten er src/map/LipidLayer.svelte.
//
// Hvert blad (leaflet) får lipidene fordelt jevnt langs SIN EGEN kurve, med et helt
// antall rundt hele den lukkede membranen. Derfor finnes det ingen skjøt, og hodene
// verken klumper seg eller sprer seg i svinger. Halene trekkes sammen eller spres etter
// krumningen, slik at de ikke krysser nabolipidet på innsiden av en skarp bue.
import type { CellLayout } from '../model/schema'
import type { Membrane } from './build'
import * as G from './geom'

export type MembraneSpec = CellLayout['membrane']

export interface BilayerIndex {
  spec: MembraneSpec
  /** Flisnøkkel «kolonne,rad» → fem tall per lipid: x, y, dx, dy, q. */
  tiles: Map<string, number[]>
  lipids: number
  /** Lengden på en hale. */
  tailLength: number
  /** Antall lipider per blad, i samme rekkefølge som membranene (ytre blad, så indre). */
  leaflets: { count: number; spacing: number }[]
}

/** Halene slutter så langt fra midten av membranen. */
const TIP_GAP = 0.7

export function indexBilayer(membranes: readonly Membrane[], spec: MembraneSpec): BilayerIndex {
  const r = spec.head
  const T = spec.thickness
  const off = T / 2 - r
  const tile = spec.tile
  const tiles = new Map<string, number[]>()
  const leaflets: BilayerIndex['leaflets'] = []
  let lipids = 0
  for (const m of membranes) {
    const base = G.resample(m.pts, true, 3)
    const nb = base.length
    const nn = G.normals(base, true)
    // krumning med fortegn: positiv der membranen buer rundt formens innside
    const curv = new Float32Array(nb)
    for (let i = 0; i < nb; i++) {
      const a = nn[(i - 2 + nb) % nb]
      const b = nn[(i + 2) % nb]
      curv[i] = Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]) / 12
    }
    for (const side of [1, -1]) {
      const line = base.map((p, i): G.Point => [
        p[0] + nn[i][0] * off * side,
        p[1] + nn[i][1] * off * side,
      ])
      const L = G.length(line, true)
      const count = Math.round(L / spec.spacing)
      const ds = L / count
      leaflets.push({ count, spacing: ds })
      let seg = 0
      let acc = 0
      let a = line[0]
      let b = line[1]
      let segLen = Math.hypot(b[0] - a[0], b[1] - a[1])
      for (let k = 0; k < count; k++) {
        const target = k * ds
        while (acc + segLen < target && seg < line.length - 1) {
          acc += segLen
          seg++
          a = line[seg]
          b = line[(seg + 1) % line.length]
          segLen = Math.hypot(b[0] - a[0], b[1] - a[1])
        }
        const t = segLen > 0 ? (target - acc) / segLen : 0
        const x = a[0] + (b[0] - a[0]) * t
        const y = a[1] + (b[1] - a[1]) * t
        let skip = false
        for (const P of m.proteins) {
          const dx = x - P.p[0]
          const dy = y - P.p[1]
          // avstand langs membranen fra proteinets midte, og tvers på den
          if (
            Math.abs(dx * -P.n[1] + dy * P.n[0]) < P.half + r + 0.6 &&
            Math.abs(dx * P.n[0] + dy * P.n[1]) < T
          ) {
            skip = true
            break
          }
        }
        if (skip) continue
        const n = nn[seg]
        // hvor tett halespissene står i forhold til hodene (1 = rett membran)
        let squeeze = 1 / (1 + curv[seg] * off * side)
        squeeze = squeeze < 0.5 ? 0.5 : squeeze > 1.35 ? 1.35 : squeeze
        const key = Math.floor(x / tile) + ',' + Math.floor(y / tile)
        let arr = tiles.get(key)
        if (!arr) tiles.set(key, (arr = []))
        arr.push(x, y, -n[0] * side, -n[1] * side, squeeze)
        lipids++
      }
    }
  }
  return { spec, tiles, lipids, tailLength: off - TIP_GAP - r, leaflets }
}

export interface TilePaths {
  heads: string
  tails: string
  lipids: number
}

const f1 = (v: number) => v.toFixed(1)

/** Path-data for én flis. Ren funksjon av flisens lipider. */
export function tilePaths(index: BilayerIndex, key: string): TilePaths {
  const arr = index.tiles.get(key) ?? []
  const r = index.spec.head
  const len = index.tailLength
  let heads = ''
  let tails = ''
  for (let i = 0; i < arr.length; i += 5) {
    const x = arr[i]
    const y = arr[i + 1]
    const dx = arr[i + 2]
    const dy = arr[i + 3]
    const q = arr[i + 4]
    const qm = (1 + q) / 2
    const tx = -dy
    const ty = dx
    // Hodet er en strek uten lengde med rund ende: en prikk med strekens bredde.
    heads += 'M' + f1(x) + ' ' + f1(y) + 'h.01'
    const sx = x + dx * r * 0.8
    const sy = y + dy * r * 0.8
    const ex = x + dx * (r + len)
    const ey = y + dy * (r + len)
    // én rett hale (mettet) og én med knekk (umettet)
    tails +=
      'M' +
      f1(sx - tx * 0.95) +
      ' ' +
      f1(sy - ty * 0.95) +
      'L' +
      f1(ex - tx * 1.25 * q) +
      ' ' +
      f1(ey - ty * 1.25 * q)
    const mx = x + dx * (r + len * 0.55)
    const my = y + dy * (r + len * 0.55)
    tails +=
      'M' +
      f1(sx + tx * 0.95) +
      ' ' +
      f1(sy + ty * 0.95) +
      'L' +
      f1(mx + tx * 2.0 * qm) +
      ' ' +
      f1(my + ty * 2.0 * qm) +
      'L' +
      f1(ex + tx * 1.1 * q) +
      ' ' +
      f1(ey + ty * 1.1 * q)
  }
  return { heads, tails, lipids: arr.length / 5 }
}

/** Luft rundt synsfeltet, så en membran i kanten ikke mangler lipider. */
const VIEW_PAD = 20

/**
 * Flisene som dekker synsfeltet [x0, y0, x1, y1] (verdensenheter), som kolonne- og
 * radgrenser: [c0, r0, c1, r1].
 */
export function tileRange(
  spec: MembraneSpec,
  view: readonly [number, number, number, number],
): [number, number, number, number] {
  const tile = spec.tile
  return [
    Math.floor((view[0] - VIEW_PAD) / tile),
    Math.floor((view[1] - VIEW_PAD) / tile),
    Math.floor((view[2] + VIEW_PAD) / tile),
    Math.floor((view[3] + VIEW_PAD) / tile),
  ]
}

/** Nøklene til flisene i et område som faktisk har lipider. */
export function tilesIn(
  index: BilayerIndex,
  range: readonly [number, number, number, number],
): string[] {
  const keys: string[] = []
  for (let cx = range[0]; cx <= range[2]; cx++) {
    for (let cy = range[1]; cy <= range[3]; cy++) {
      const key = cx + ',' + cy
      if (index.tiles.has(key)) keys.push(key)
    }
  }
  return keys
}

/**
 * Ferdige fliser, holdt i minnet etter sist brukt. De eldste som ikke vises, kastes når
 * det er flere enn max(maxTiles, antall synlige).
 */
export class TileCache {
  private readonly built = new Map<string, TilePaths>()
  private readonly index: BilayerIndex

  constructor(index: BilayerIndex) {
    this.index = index
  }

  get size(): number {
    return this.built.size
  }

  /** Path-data for de synlige flisene, i samme rekkefølge som nøklene. */
  show(keys: readonly string[]): (TilePaths & { key: string })[] {
    const out = keys.map((key) => {
      let paths = this.built.get(key)
      if (paths)
        this.built.delete(key) // flyttes bakerst: sist brukt
      else paths = tilePaths(this.index, key)
      this.built.set(key, paths)
      return { key, ...paths }
    })
    const cap = Math.max(this.index.spec.maxTiles, keys.length)
    const visible = new Set(keys)
    for (const key of this.built.keys()) {
      if (this.built.size <= cap) break
      if (!visible.has(key)) this.built.delete(key)
    }
    return out
  }
}
