// Figuren for en stasjon som tegnes som et korn (`glyph: granule` i layouten): et rundt
// nøste av forgrenede kjeder rundt et lite protein i midten, slik forelesningens figur av
// glykogenkornet ser ut. Ren tegning: kjedene er perler (enhetene) på rette stykker, og en
// gren går ut fra en perle på skrå. De ytterste perlene (endene) tegnes som små sekskanter.
//
// Alt i verdensenheter med sentrum i origo, innenfor radien GRANULE.radius (figuren vokser
// med kartet, som strukturformlene). Regnes ut én gang. Ingen biokjemi her: hva figuren forestiller, står i innholdet og i tegnforklaringen.
import { GRANULE } from '../derive/layout'

export interface GranuleArt {
  /** Strekene mellom perlene, som én path. */
  bonds: string
  /** Perlene langs kjedene (ikke endene). */
  units: { x: number; y: number }[]
  /** Endene ytterst, som sekskanter (én path). */
  ends: string
  /** Punktene der en gren går ut (til en litt større perle). */
  branches: { x: number; y: number }[]
  /** Radien på proteinet i midten, og på perlene. */
  core: number
  unit: number
}

const round = (v: number) => Math.round(v * 100) / 100

function hexagon(x: number, y: number, r: number): string {
  const corners = Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i + Math.PI / 6
    return `${round(x + r * Math.cos(a))} ${round(y + r * Math.sin(a))}`
  })
  return `M ${corners.join(' L ')} Z`
}

/**
 * Kornet: `arms` hovedkjeder ut fra midten, hver med to greiner. Avstanden mellom perlene
 * og vinklene er valgt så endene fyller kanten jevnt uten at kjedene krysser hverandre.
 */
export function granuleArt(radius: number = GRANULE.radius): GranuleArt {
  const arms = 6
  const core = radius * 0.17
  const end = radius * 0.1
  const step = (radius * 0.97 - core - end) / 4.3
  const bonds: string[] = []
  const units: { x: number; y: number }[] = []
  const ends: string[] = []
  const branches: { x: number; y: number }[] = []
  const at = (x: number, y: number, angle: number, d: number) => ({
    x: round(x + Math.cos(angle) * d),
    y: round(y + Math.sin(angle) * d),
  })

  /** En kjede på `count` perler fra (x, y) i retningen `angle`. Den siste er en ende. */
  const chain = (x: number, y: number, angle: number, count: number) => {
    const points = [{ x, y }]
    for (let i = 1; i <= count; i++) points.push(at(x, y, angle, i * step))
    bonds.push(`M ${points.map((p) => `${p.x} ${p.y}`).join(' L ')}`)
    points.slice(1, -1).forEach((p) => units.push(p))
    const last = points[points.length - 1]
    ends.push(hexagon(last.x, last.y, end))
    return points
  }

  for (let i = 0; i < arms; i++) {
    const angle = (2 * Math.PI * i) / arms + 0.35
    const start = at(0, 0, angle, core + step * 0.3)
    const main = chain(start.x, start.y, angle, 4)
    // To greiner: én tidlig til den ene siden, én senere til den andre.
    const first = main[1]
    const second = main[2]
    branches.push(first, second)
    chain(first.x, first.y, angle + 0.62, 3)
    chain(second.x, second.y, angle - 0.55, 2)
  }
  return {
    bonds: bonds.join(' '),
    units,
    ends: ends.join(' '),
    branches,
    core: round(core),
    unit: round(radius * 0.055),
  }
}
