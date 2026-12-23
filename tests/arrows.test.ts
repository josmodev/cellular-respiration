// Tester for pilsystemet: målene og formene i src/derive/arrows.ts, banegeometrien i
// src/derive/layout.ts som pilene bygger på, størrelsestrinnene i src/map/lod.ts og
// det kartet faktisk tegner for glykolysen (src/map/view.ts).
import { describe, expect, test } from 'vitest'
import {
  ARROW_STEPS,
  type ArrowStep,
  BADGE,
  badgeSide,
  CROWDED_FACTOR,
  CROWDED_GAP,
  diamondPath,
  HEAD_GAP,
  HEAD_KINDS,
  headKind,
  headOutline,
  headPath,
  headPixels,
  headReach,
  headShaftHalf,
  headSize,
  headStroke,
  headTrim,
  laneOffset,
  NO_TRIM,
  SHAFT,
  shaftWidth,
  STEP_SCALE,
  trimHead,
  trimLabel,
  trimWorld,
  visibleRange,
} from '../src/derive/arrows'
import {
  chordAngle,
  computeLayout,
  GLYPH,
  isStraight,
  lanePath,
  pathAnchor,
  pathLength,
} from '../src/derive/layout'
import { layoutFileYaml } from '../src/map/layoutMode'
import {
  COMPACT_LIMIT,
  initialArrowStep,
  labelScale,
  LOD_LIMITS,
  MAX_ZOOM,
  nextArrowStep,
  STEP_LABEL_SCALE,
} from '../src/map/lod'
import {
  badgeBox,
  beadPaths,
  buildEdgeViews,
  buildPortViews,
  type EdgeView,
  FAINT_RETURN_FACTOR,
  keyArrow,
} from '../src/map/view'
import { loadGraph } from '../src/model/load'

/** Tallene i en path, i rekkefølge. */
const numbers = (d: string) => (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number)
/** Punktene i en path som bare har M og L. */
const points = (d: string) => {
  const n = numbers(d)
  return Array.from({ length: n.length / 2 }, (_, i) => ({ x: n[2 * i], y: n[2 * i + 1] }))
}

describe('størrelsestrinn', () => {
  test('fire trinn, og tegnene blir større jo lenger inn man zoomer', () => {
    expect(ARROW_STEPS).toEqual(['compact', 'mid', 'near', 'atom'])
    for (const key of ['hs', 'ws', 'bs'] as const) {
      const values = ARROW_STEPS.map((step) => STEP_SCALE[step][key])
      expect([...values].sort((a, b) => a - b)).toEqual(values)
    }
    expect(STEP_SCALE.near).toEqual({ hs: 1, ws: 1, bs: 1 })
  })

  test('trinnet følger zoomnivået, med to trinn i nivået «vei»', () => {
    expect(nextArrowStep('mid', 'atom', MAX_ZOOM)).toBe('atom')
    expect(nextArrowStep('mid', 'near', 1)).toBe('near')
    expect(nextArrowStep('near', 'mid', 0.5)).toBe('mid')
    expect(nextArrowStep('near', 'mid', 0.24)).toBe('compact')
    expect(initialArrowStep('mid', 0.24)).toBe('compact')
    expect(initialArrowStep('mid', 0.4)).toBe('mid')
    expect(initialArrowStep('near', 1)).toBe('near')
  })

  test('hysterese: trinnet skifter ikke mens skalaen svinger mellom grensene', () => {
    const [down, up] = COMPACT_LIMIT
    expect(down).toBeLessThan(up)
    expect(down).toBeGreaterThan(LOD_LIMITS.farMid[1])
    expect(up).toBeLessThan(LOD_LIMITS.midNear[0])
    const inside = [down + 0.001, (down + up) / 2, up - 0.001]
    for (const start of ['compact', 'mid'] as ArrowStep[]) {
      let step = start
      for (let i = 0; i < 12; i++) {
        step = nextArrowStep(step, 'mid', inside[i % inside.length])
        expect(step).toBe(start)
      }
    }
    expect(nextArrowStep('compact', 'mid', up + 0.005)).toBe('mid')
    expect(nextArrowStep('mid', 'mid', down - 0.005)).toBe('compact')
    // Kommer man inn fra et annet nivå midt i båndet, er det vanlige trinnet det trygge.
    expect(nextArrowStep('near', 'mid', (down + up) / 2)).toBe('mid')
  })

  test('hvert trinn har en typisk etikettskala innenfor sitt eget område', () => {
    expect(STEP_LABEL_SCALE.compact).toBeGreaterThan(STEP_LABEL_SCALE.mid)
    expect(STEP_LABEL_SCALE.mid).toBeGreaterThan(STEP_LABEL_SCALE.near)
    expect(STEP_LABEL_SCALE.near).toBeGreaterThan(STEP_LABEL_SCALE.atom)
    expect(STEP_LABEL_SCALE.compact).toBeLessThanOrEqual(labelScale(0.01))
    expect(STEP_LABEL_SCALE.atom).toBeGreaterThanOrEqual(labelScale(MAX_ZOOM))
  })
})

describe('skaft', () => {
  test('irreversible skaft er tykkere, og dobbeltspor har plass til to spor og en kanal', () => {
    expect(shaftWidth(true, false)).toBeGreaterThan(shaftWidth(false, false) * 1.25)
    for (const irreversible of [false, true]) {
      const total = shaftWidth(irreversible, true)
      const lane = (total - SHAFT.channel) / 2
      expect(lane).toBeGreaterThan(SHAFT.channel)
      // Midten av hvert spor: halve kanalen pluss et halvt spor ut fra midtlinjen.
      expect(laneOffset(irreversible)).toBeCloseTo(SHAFT.channel / 2 + lane / 2)
    }
  })
})

describe('pilhoder', () => {
  test('ett slag per ende: irreversibelt har samme hode uansett rolle', () => {
    expect(headKind(true, false, 'forward')).toBe('irreversible')
    expect(headKind(true, false, 'return')).toBe('irreversible')
    expect(headKind(false, false, 'forward')).toBe('forward')
    expect(headKind(false, false, 'return')).toBe('return')
    expect(headKind(true, true, 'forward')).toBe('doubleIrreversible')
    expect(headKind(false, true, 'forward')).toBe('doubleForward')
    expect(headKind(false, true, 'return')).toBe('doubleReturn')
  })

  test('omrisset har spissen i origo, er symmetrisk og åpent i skaftenden', () => {
    const size = headSize('irreversible', 'near')
    const sh = 2.6
    const d = headOutline(size, sh)
    expect(d.endsWith('Z')).toBe(false)
    expect(d).toContain(' 0 0 ')
    const n = numbers(d)
    const pts = Array.from({ length: n.length / 2 }, (_, i) => ({ x: n[2 * i], y: n[2 * i + 1] }))
    // Første og siste punkt ligger på hver sin kant av skaftet, like langt bak.
    const first = pts[0]
    const last = pts[pts.length - 1]
    expect(first).toEqual({ x: last.x, y: -last.y })
    expect(first.y).toBe(-sh)
    // Hodet starter to enheter oppstrøms for svellingen, så hode og skaft overlapper.
    expect(first.x).toBeCloseTo(-size.L + size.d - size.fl - 2)
    // Speilsymmetrisk om x-aksen.
    pts.forEach((p, i) => {
      const mirror = pts[pts.length - 1 - i]
      expect(mirror.x).toBeCloseTo(p.x)
      expect(mirror.y).toBeCloseTo(-p.y)
    })
    // Mothakene er det bredeste og bakerste punktet på selve hodet.
    expect(Math.max(...pts.map((p) => p.y))).toBe(size.H)
    expect(pts.some((p) => p.x === -size.L && p.y === size.H)).toBe(true)
    // Ingenting stikker foran spissen.
    expect(Math.max(...pts.map((p) => p.x))).toBe(0)
  })

  test('halsen er bredere enn skaftet, og irreversible hoder sveller over en lengre strekning', () => {
    for (const kind of HEAD_KINDS) {
      const size = headSize(kind, 'near')
      expect(size.nx, kind).toBeGreaterThan(0)
      expect(size.H, kind).toBeGreaterThan(headShaftHalf(kind, 'near') + size.nx)
      expect(size.d, kind).toBeLessThan(size.L / 3)
    }
    expect(headSize('irreversible', 'near').fl).toBeGreaterThan(2 * headSize('forward', 'near').fl)
    expect(headSize('doubleIrreversible', 'atom').fl).toBeGreaterThan(
      2 * headSize('doubleForward', 'atom').fl,
    )
    // I nivået «vei» er det trangt mellom stasjonene: svellingen kortes ned.
    for (const step of ['compact', 'mid'] as const) {
      expect(headSize('irreversible', step).fl).toBeLessThanOrEqual(12)
      expect(headSize('irreversible', step).nx).toBe(1.5)
      expect(headSize('irreversible', step).L).toBe(headSize('irreversible', 'near').L)
    }
    expect(headSize('forward', 'mid')).toEqual(headSize('forward', 'near'))
  })

  test('forhodet er større enn returhodet, og det irreversible er størst', () => {
    for (const step of ARROW_STEPS) {
      const forward = headPixels('forward', step)
      const back = headPixels('return', step)
      const one = headPixels('irreversible', step)
      expect(forward.length).toBeGreaterThan(back.length * 1.3)
      expect(forward.width).toBeGreaterThan(back.width * 1.3)
      expect(one.length).toBeGreaterThan(forward.length)
      expect(headPixels('doubleForward', step).width).toBeGreaterThan(forward.width)
    }
    // Minste irreversible hode er rundt 19 piksler langt. Før var det 13.
    expect(headPixels('irreversible', 'compact').length).toBeGreaterThan(19)
    expect(headPixels('irreversible', 'near')).toEqual({ length: 29, width: 28 })
  })

  test('24 ferdige former: én per slag og trinn, og de regnes ut bare én gang', () => {
    const all = new Set<string>()
    for (const kind of HEAD_KINDS) {
      for (const step of ARROW_STEPS) {
        const d = headPath(kind, step)
        expect(d.startsWith('M ')).toBe(true)
        expect(headPath(kind, step)).toBe(d)
        all.add(d)
      }
    }
    expect(all.size).toBe(HEAD_KINDS.length * ARROW_STEPS.length)
    // Et trangt hode er mindre på skjermen, så skaftet er bredere målt i hodets egne enheter.
    expect(headShaftHalf('forward', 'near', CROWDED_FACTOR)).toBeCloseTo(
      headShaftHalf('forward', 'near') / CROWDED_FACTOR,
    )
    expect(headPath('forward', 'near', CROWDED_FACTOR)).not.toBe(headPath('forward', 'near'))
  })

  test('skaftet i hodets enheter og konturen holder samme bredde på skjermen på alle trinn', () => {
    for (const step of ARROW_STEPS) {
      const { hs, ws } = STEP_SCALE[step]
      for (const kind of HEAD_KINDS) {
        const half = headShaftHalf(kind, step)
        // Tilbake til etikettenheter: halve skaftbredden ganger strekskalaen.
        const wide = kind.startsWith('double')
        const irreversible = kind.toLowerCase().includes('irreversible')
        expect(half * hs).toBeCloseTo((shaftWidth(irreversible, wide) * ws) / 2)
      }
      expect(headStroke(step) * hs).toBeCloseTo(SHAFT.casing * ws, 1)
    }
  })
})

describe('kutt ved stasjonen', () => {
  test('skaftet kuttes ved halsen på hodet, og ikke der det ikke står noe hode', () => {
    const trim = headTrim('forward', 6.5 + HEAD_GAP)
    expect(trim).toEqual({ r: 9.5, h: 19, hc: 19, w: 0 })
    expect(headReach('forward')).toBe(19)
    expect(headReach('forward', CROWDED_FACTOR)).toBeCloseTo(19 * CROWDED_FACTOR)
    expect(trimLabel(trim, 'near')).toBe(9.5 + 19)
    expect(trimLabel(trim, 'mid')).toBeCloseTo(9.5 + 19 * 0.78)
    expect(trimWorld(trim, 'near', 2)).toBe(57)
    expect(trimLabel(NO_TRIM, 'atom')).toBe(0)
  })

  test('helt ute er hodene på et dobbeltspor kortere, og skaftet kuttes ved den nye halsen', () => {
    for (const kind of ['doubleIrreversible', 'doubleForward', 'doubleReturn'] as const) {
      const near = headSize(kind, 'near')
      const compact = headSize(kind, 'compact')
      expect(compact.L, kind).toBeLessThan(near.L)
      expect(compact.H, kind).toBeLessThan(near.H)
      // Fortsatt bredere enn halsen, så det er et pilhode og ikke en kile.
      expect(compact.H, kind).toBeGreaterThan(headShaftHalf(kind, 'compact') + compact.nx + 2)
      expect(headReach(kind, 1, 'compact')).toBe(compact.L - compact.d)
      expect(headReach(kind, 1, 'compact')).toBeLessThan(headReach(kind))
      expect(headReach(kind, 1, 'mid')).toBe(headReach(kind))
    }
    // Like lange som hodene på et enkelt spor, bare bredere.
    expect(headSize('doubleForward', 'compact').L).toBe(headSize('forward', 'compact').L)
    expect(headSize('doubleReturn', 'compact').L).toBe(headSize('return', 'compact').L)
    // Kuttet følger trinnet.
    const trim = headTrim('doubleForward', 9.5)
    expect(trim.hc).toBeLessThan(trim.h)
    expect(trimHead(trim, 'compact')).toBe(trim.hc)
    expect(trimHead(trim, 'mid')).toBe(trim.h)
    expect(trimLabel(trim, 'compact')).toBeCloseTo(9.5 + trim.hc * STEP_SCALE.compact.hs)
    expect(trimLabel(trim, 'near')).toBe(9.5 + trim.h)
  })

  test('den synlige delen ligger mellom de to kuttene, og blir aldri negativ', () => {
    const a = headTrim('return', 9.5)
    const b = headTrim('forward', 9.5)
    expect(visibleRange(240, a, b, 'near', 1)).toEqual([9.5 + 12.6, 240 - 28.5])
    expect(visibleRange(240, NO_TRIM, b, 'near', 1)[0]).toBe(0)
    // Så langt ute at hodene møtes: ingenting igjen, men heller ikke baklengs.
    const [from, to] = visibleRange(40, a, b, 'near', 1)
    expect(to).toBe(from)
  })
})

describe('trinnummer', () => {
  test('romben er større enn sirkelen, med ring utenfor', () => {
    expect(BADGE.rate).toBeGreaterThan(BADGE.radius)
    expect(BADGE.rateRing).toBeGreaterThan(BADGE.rate)
    expect(BADGE.rateCompact).toBeLessThan(BADGE.radius)
    expect(diamondPath(15.5)).toBe('M 0 -15.5 L 15.5 0 L 0 15.5 L -15.5 0 Z')
    expect(GLYPH.badgeRadius).toBe(BADGE.radius)
  })
})

describe('banegeometri', () => {
  const straight = 'M 400 200 L 400 400'
  const curve = 'M 0 0 C 160 0 160 240 320 240'
  // Vinkel med avrundet hjørne, slik route: ortho lager den.
  const ortho = 'M 0 0 L 0 140 C 0 200 0 200 60 200 L 300 200'

  test('lengde og punkt langs banen', () => {
    expect(pathLength(straight)).toBe(200)
    expect(pathAnchor(straight, 50)).toEqual({ x: 400, y: 250, angle: 90 })
    expect(pathLength(curve)).toBeGreaterThan(Math.hypot(320, 240))
    expect(pathLength(curve)).toBeLessThan(320 + 240)
    const middle = pathAnchor(curve, pathLength(curve) / 2)
    expect(middle.x).toBeCloseTo(160, 0)
    expect(middle.y).toBeCloseTo(120, 0)
    expect(pathLength(ortho)).toBeGreaterThan(140 + 240 + Math.hypot(60, 60))
    expect(isStraight(straight)).toBe(true)
    expect(isStraight(curve)).toBe(false)
    expect(isStraight(ortho)).toBe(false)
  })

  test('et hode i enden av en rett bane peker langs banen, i begge ender', () => {
    expect(chordAngle(straight, 'end', 30)).toBe(90)
    expect(chordAngle(straight, 'start', 30)).toBe(-90)
    expect(chordAngle('M 0 0 L 300 300', 'end', 40)).toBe(45)
  })

  test('på en buet bane følger hodet korden over den delen det dekker', () => {
    // Kurven kommer inn vannrett i (320, 240), ovenfra og fra venstre.
    const short = chordAngle(curve, 'end', 10)
    const long = chordAngle(curve, 'end', 120)
    expect(short).toBeGreaterThan(0)
    expect(short).toBeLessThan(5)
    expect(long).toBeGreaterThan(short + 5)
    expect(long).toBeLessThan(60)
    // I starten peker hodet tilbake mot startstasjonen: mot vest, og litt oppover.
    const back = chordAngle(curve, 'start', 120)
    expect(Math.abs(back)).toBeGreaterThan(120)
    expect(Math.sin((back * Math.PI) / 180)).toBeLessThan(0)
    // Korden kan ikke bli lengre enn banen.
    expect(chordAngle(curve, 'end', 1e6)).toBeCloseTo((Math.atan2(240, 320) * 180) / Math.PI, 1)
  })

  test('midtlinjen kuttes i begge ender', () => {
    expect(lanePath(straight, 30, 150)).toBe('M 400 230 L 400 350')
    expect(lanePath(straight, 150, 150)).toBe('')
    expect(lanePath(straight, 190, 20)).toBe('')
  })

  test('de to sporene i et dobbeltspor ligger like langt ut på hver side', () => {
    // Banen går nedover: høyre for reiseretningen er mot vest.
    expect(lanePath(straight, 0, 200, 3)).toBe('M 397 200 L 397 400')
    expect(lanePath(straight, 0, 200, -3)).toBe('M 403 200 L 403 400')
  })

  test('sporene følger en buet og en vinklet bane i fast avstand', () => {
    for (const d of [curve, ortho, 'M 0 0 L 300 300']) {
      const total = pathLength(d)
      const offset = 3
      const right = points(lanePath(d, 10, total - 10, offset))
      const left = points(lanePath(d, 10, total - 10, -offset))
      expect(right.length).toBe(left.length)
      expect(right.length).toBeGreaterThanOrEqual(2)
      right.forEach((p, i) => {
        // Samme punkt på midtlinjen gir ett punkt på hvert spor, to avstander fra hverandre.
        expect(Math.hypot(p.x - left[i].x, p.y - left[i].y)).toBeCloseTo(2 * offset, 1)
      })
      // Et spor starter og slutter der midtlinjen gjør det, forskjøvet til siden.
      const centre = points(lanePath(d, 10, total - 10))
      expect(Math.hypot(right[0].x - centre[0].x, right[0].y - centre[0].y)).toBeCloseTo(offset, 1)
      const first = pathAnchor(d, 10)
      expect(centre[0].x).toBeCloseTo(first.x, 1)
      expect(centre[0].y).toBeCloseTo(first.y, 1)
      const last = pathAnchor(d, total - 10)
      expect(centre[centre.length - 1].x).toBeCloseTo(last.x, 1)
      expect(centre[centre.length - 1].y).toBeCloseTo(last.y, 1)
    }
  })
})

describe('pilene på det ekte kartet', () => {
  const { graph } = loadGraph()
  const map = computeLayout(graph)
  const views = buildEdgeViews(graph, map)
  const view = (id: string): EdgeView => {
    const found = views.find((v) => v.reaction.id === id)
    if (!found) throw new Error(`${id} er ikke tegnet`)
    return found
  }

  test('irreversibelt: ett hode ved produktet. Reversibelt: to, det store i veiens retning', () => {
    for (const v of views) {
      if (v.irreversible) {
        // Ett hode ved hvert produkt. En gren som fører et ekstra substrat inn (acetyl-CoA
        // inn i ringen ved sitrat), har ikke noe hode.
        const productBranches = v.edge.branches.filter((b) => b.role === 'product').length
        expect(v.heads.length, v.reaction.id).toBe(1 + productBranches)
        expect(v.shafts[0].start, v.reaction.id).toEqual(NO_TRIM)
      } else {
        expect(v.heads.length, v.reaction.id).toBeGreaterThanOrEqual(2)
        const [forward, back] = v.heads
        expect(forward.kind, v.reaction.id).toBe(v.multiple ? 'doubleForward' : 'forward')
        expect(back.kind, v.reaction.id).toBe(v.multiple ? 'doubleReturn' : 'return')
        expect([forward.x, forward.y]).toEqual([v.edge.end.x, v.edge.end.y])
        expect([back.x, back.y]).toEqual([v.edge.start.x, v.edge.start.y])
      }
      expect(v.flow, v.reaction.id).toBe('forward')
      expect(v.dimmed, v.reaction.id).toBe(false)
    }
    expect(views.some((v) => v.irreversible)).toBe(true)
    expect(views.some((v) => !v.irreversible && v.multiple)).toBe(true)
  })

  test('hodene på en rett kant peker langs kanten, likt på alle trinn', () => {
    const pgi = view('phosphoglucose-isomerase')
    const [forward, back] = pgi.heads
    for (const step of ARROW_STEPS) {
      expect(forward.angle[step]).toBe(pgi.edge.end.angle)
      expect(back.angle[step]).toBe(pgi.edge.start.angle - 180)
    }
    // Pilspissen står tre enheter utenfor stasjonsringen, også ved et knutepunkt (G6P).
    expect(forward.offset).toBe(GLYPH.stationRadius + HEAD_GAP)
    expect(back.offset).toBe(GLYPH.hubRadius + HEAD_GAP)
    expect(pgi.shafts[0].end).toEqual(headTrim('forward', forward.offset))
    expect(pgi.shafts[0].start).toEqual(headTrim('return', back.offset))
  })

  test('på den buede kanten til laktat følger hodene buen, mer jo større de er i verden', () => {
    const ldh = view('lactate-dehydrogenase')
    expect(isStraight(ldh.edge.d)).toBe(false)
    const [forward] = ldh.heads
    const tangent = ldh.edge.end.angle
    const off = (step: ArrowStep) => Math.abs(forward.angle[step] - tangent)
    expect(off('atom')).toBeLessThan(off('near'))
    expect(off('near')).toBeLessThan(off('mid'))
    expect(off('mid')).toBeLessThan(off('compact'))
    expect(off('atom')).toBeGreaterThan(0)
    expect(off('compact')).toBeLessThan(45)
  })

  test('spaltingen: ett returhode ved substratet og ett forhode per produkt', () => {
    const aldolase = view('aldolase')
    const { edge } = aldolase
    expect(edge.branches).toHaveLength(1)
    const [branch] = edge.branches
    expect(branch.role).toBe('product')
    expect(aldolase.heads.map((h) => h.kind)).toEqual(['forward', 'return', 'forward'])
    expect(aldolase.heads.map((h) => [h.x, h.y])).toEqual([
      [edge.end.x, edge.end.y],
      [edge.start.x, edge.start.y],
      [branch.at.x, branch.at.y],
    ])
    // Grenen følger hovedsporet fra substratet og kuttes likt som det der.
    expect(aldolase.shafts).toHaveLength(2)
    expect(aldolase.shafts[1].start).toEqual(aldolase.shafts[0].start)
    expect(aldolase.shafts[1].own).toEqual([branch.shared, branch.length])
    expect(branch.d.startsWith(`M ${edge.start.x} ${edge.start.y} L `)).toBe(true)
    // Grenen forlater sporet i sporets retning: punktet like etter delingen ligger
    // fortsatt så godt som på sporet.
    const after = pathAnchor(branch.d, branch.shared + 8)
    expect(Math.abs(after.x - edge.start.x)).toBeLessThan(1.5)
    expect(after.y).toBeGreaterThan(edge.start.y + branch.shared)
    // Trinnummeret står på den felles delen, før delingen og etter returhodet.
    const along = edge.mid.y - edge.start.y
    expect(edge.mid.x).toBe(edge.start.x)
    expect(along).toBeLessThan(branch.shared)
    expect(along).toBeGreaterThan(80)
    expect(aldolase.centreBadge).toBe(false)
    // Glorien og treffflaten dekker både spor og gren.
    expect(aldolase.outline).toBe(`${edge.d} ${branch.d}`)
  })

  test('triosefosfatisomerase er en vanlig reversibel kant med det store hodet ved G3P', () => {
    const tpi = view('triose-phosphate-isomerase')
    expect(tpi.edge.to).toBe('glyceraldehyde-3-phosphate')
    expect(tpi.edge.branches).toEqual([])
    expect(tpi.heads.map((h) => h.kind)).toEqual(['forward', 'return'])
  })

  test('der tre hoder møtes i én stasjon, tegnes de mindre og litt lenger ut', () => {
    const g3p = map.nodes.get('glyceraldehyde-3-phosphate')
    if (!g3p) throw new Error('G3P er ikke plassert')
    const meeting = views.flatMap((v) => v.heads.filter((h) => h.x === g3p.x && h.y === g3p.y))
    expect(meeting).toHaveLength(3)
    for (const head of meeting) {
      expect(head.factor).toBe(CROWDED_FACTOR)
      expect(head.offset).toBe(GLYPH.stationRadius + CROWDED_GAP)
    }
    // Skaftene kuttes tilsvarende kortere.
    const tpi = view('triose-phosphate-isomerase')
    expect(tpi.shafts[0].end.h).toBeCloseTo(headReach('forward', CROWDED_FACTOR))
    // Alle andre hoder har full størrelse. Unntaket er hodet tilbake der layouten ber om
    // et lite og blekt (`returnHead: faint`, suksinat under kompleks II).
    // I β-oksidasjonen møtes tre hoder i β-ketoacyl-CoA, men den siste runden kommer inn
    // fra en side der ingen andre hoder står (crowd: false), så hodene der er som ellers.
    // I kjernen møtes de tre utskjæringsveiene i gapet i DNA-tråden, og de er trange på
    // samme måte.
    const gap = map.nodes.get('gapped-dna')
    if (!gap) throw new Error('Gapet i DNA-tråden er ikke plassert')
    const repair = views.flatMap((v) => v.heads.filter((h) => h.x === gap.x && h.y === gap.y))
    expect(repair.map((h) => h.factor)).toEqual([CROWDED_FACTOR, CROWDED_FACTOR, CROWDED_FACTOR])
    const others = views
      .flatMap((v) => v.heads)
      .filter((h) => !meeting.includes(h) && !repair.includes(h))
    expect(others.every((h) => h.factor === (h.faint ? FAINT_RETURN_FACTOR : 1))).toBe(true)
    expect(others.filter((h) => h.faint)).toHaveLength(1)
  })

  test('retningen kan snus eller tas bort for et reversibelt trinn, og trinn kan tones ned', () => {
    const id = 'phosphoglycerate-mutase'
    const reversed = buildEdgeViews(graph, map, new Map([[id, { flow: 'reverse' }]]))
    const turned = reversed.find((v) => v.reaction.id === id)
    expect(turned?.multiple).toBe(true)
    expect(turned?.flow).toBe('reverse')
    // Hodet ved produktet er nå det lille, og det store står ved substratet.
    expect(turned?.heads.map((h) => h.kind)).toEqual(['doubleReturn', 'doubleForward'])

    const still = buildEdgeViews(graph, map, new Map([[id, { flow: 'none', dimmed: true }]]))
    const flat = still.find((v) => v.reaction.id === id)
    expect(flat?.dimmed).toBe(true)
    expect(flat?.heads.map((h) => h.kind)).toEqual(['doubleForward', 'doubleForward'])
    expect(flat?.heads.map((h) => h.factor)).toEqual([CROWDED_FACTOR, CROWDED_FACTOR])
    expect(flat?.shafts[0].start).toEqual(flat?.shafts[0].end)

    // Et irreversibelt trinn har én retning, uansett hva tilstanden sier.
    const forced = buildEdgeViews(graph, map, new Map([['hexokinase', { flow: 'reverse' }]]))
    const hk = forced.find((v) => v.reaction.id === 'hexokinase')
    expect(hk?.flow).toBe('forward')
    expect(hk?.heads).toHaveLength(1)
  })

  test('perlene på et valgt trinn: midtlinjen, eller ett løp per spor i et dobbeltspor', () => {
    const pgi = view('phosphoglucose-isomerase')
    const single = beadPaths(pgi, 'near', 1)
    expect(single).toHaveLength(1)
    const [from, to] = visibleRange(240, pgi.shafts[0].start, pgi.shafts[0].end, 'near', 1)
    const [a, b] = points(single[0])
    // Perlene holder seg på det synlige skaftet, med litt luft til hodene.
    expect(a.y - pgi.edge.start.y).toBeGreaterThan(from)
    expect(b.y - pgi.edge.start.y).toBeLessThan(to)
    expect(a.x).toBe(pgi.edge.start.x)

    const pgk = view('phosphoglycerate-kinase')
    expect(pgk.multiple).toBe(true)
    const lanes = beadPaths(pgk, 'near', 1)
    expect(lanes).toHaveLength(2)
    const xs = lanes.map((d) => points(d)[0].x - pgk.edge.start.x)
    expect(xs[0]).toBeCloseTo(-xs[1])
    expect(Math.abs(xs[0])).toBeCloseTo(laneOffset(false))
    // Dobbeltsporet til laktat er buet: sporene følger buen.
    const curved = beadPaths(view('lactate-dehydrogenase'), 'near', 1)
    expect(curved).toHaveLength(2)
    expect(points(curved[0]).length).toBeGreaterThan(10)

    // En gren får bare perler på sin egen del, ikke oppå hovedsporets.
    const aldolase = view('aldolase')
    const [trunk, branch] = beadPaths(aldolase, 'near', 1)
    expect(points(trunk)[0].y).toBeLessThan(points(branch)[0].y)
    expect(points(branch)[0].y - aldolase.edge.start.y).toBeCloseTo(
      aldolase.edge.branches[0].shared,
    )
  })

  test('trinnummeret: ved siden av sporet i nivået «vei», ellers på sporet i edge.mid', () => {
    const pgi = view('phosphoglucose-isomerase')
    const pfk = view('pfk1')
    expect(pfk.rateLimiting).toBe(true)

    const centreOf = (box: { x: number; y: number; w: number; h: number }) => ({
      x: box.x + box.w / 2,
      y: box.y + box.h / 2,
    })
    const ls = 3
    for (const step of ['compact', 'mid'] as const) {
      const { bs, ws } = STEP_SCALE[step]
      // Vanlige trinnummer vises på begge trinn, også helt ute.
      const box = badgeBox(pgi, step, ls)
      expect(box.w).toBeCloseTo(2 * BADGE.radius * bs * ls)
      const side = badgeSide(false, false, step)
      expect(side).toBeCloseTo((SHAFT.reversible * ws) / 2 + BADGE.radius * bs + BADGE.sideGap)
      // Ved siden av sporet, på enzymnavnets side, klar av skaftet og konturen.
      expect(centreOf(box).x).toBeCloseTo(pgi.edge.mid.x + pgi.edge.normal.x * side * ls)
      expect(side - BADGE.radius * bs).toBeGreaterThan(((SHAFT.reversible + SHAFT.casing) * ws) / 2)
      // Ut for midten av det synlige skaftet. Returhodet er minst, så det er litt mot substratet.
      const [from, to] = visibleRange(240, pgi.shafts[0].start, pgi.shafts[0].end, step, ls)
      expect(centreOf(box).y).toBeCloseTo(pgi.edge.start.y + (from + to) / 2)
      expect(centreOf(box).y).toBeLessThan(pgi.edge.mid.y)
      // Et bredere spor skyver nummeret lenger ut.
      expect(badgeSide(false, true, step)).toBeGreaterThan(side)
      expect(badgeSide(true, true, step)).toBeGreaterThan(badgeSide(false, true, step))
      // Romben på det hastighetsbegrensende trinnet står på sporet.
      expect(centreOf(badgeBox(pfk, step, ls)).x).toBe(pfk.edge.mid.x)
    }
    expect(badgeBox(pfk, 'compact', 4).w).toBe(2 * BADGE.rateCompact * 4)
    // Irreversibelt: bare ett hode, så merket flyttes tydelig mot substratet.
    expect(centreOf(badgeBox(pfk, 'mid', ls)).y).toBeLessThan(
      centreOf(badgeBox(pgi, 'mid', ls)).y - 20 + 240,
    )
    expect(centreOf(badgeBox(pfk, 'mid', ls)).y).toBeLessThan(pfk.edge.mid.y - 10)
    // Fra nivået «reaksjon» henger enzymnavn og kofaktorbue på edge.mid: ingen flytting.
    for (const step of ['near', 'atom'] as const) {
      expect(badgeSide(false, false, step)).toBe(0)
      expect(centreOf(badgeBox(pgi, step, 1))).toEqual({ x: pgi.edge.mid.x, y: pgi.edge.mid.y })
      expect(badgeBox(pfk, step, 1).w).toBe(2 * BADGE.rateRing)
    }
    // Spaltingen: merket står ut for der layouten har satt det, like før delingen, og på
    // motsatt side av grenen til DHAP.
    const aldolase = view('aldolase')
    const split = centreOf(badgeBox(aldolase, 'mid', ls))
    expect(split.y).toBeCloseTo(aldolase.edge.mid.y)
    expect(split.x).toBeGreaterThan(aldolase.edge.mid.x)
    expect(aldolase.edge.branches[0].at.x).toBeLessThan(aldolase.edge.mid.x)
  })

  test('kofaktorbuen får fargefamilie fra innholdet, og «×n» står før trinnummeret', () => {
    expect(view('hexokinase').arcKind).toBe('energy')
    expect(view('gapdh').arcKind).toBe('redox')
    expect(view('enolase').arcKind).toBe('other')
    // Merket står der en vei begynner å gå flere ganger: på glyseraldehyd-3-fosfat-
    // dehydrogenase i glykolysen, og på det første egne trinnet i glukoneogenesen og
    // variantene av den (de går to ganger per glukose helt fra starten). I β-oksidasjonen
    // står «×7» på første trinn i runden og «×6» på tiolasen (den siste runden går én gang).
    // I pentosefosfatveien står «×2» på epimerasen: to av tre ribulose-5-fosfat blir til
    // xylulose-5-fosfat. Glutamatdehydrogenase går to ganger i aminosyremetabolismen: én
    // gang for glutamatet fra ALT og én for glutamatet fra AST. I fettsyresyntesen står «×8»
    // på sitrattransporten, «×7» på acetyl-CoA-karboksylase og «×7» på forlengelsen i
    // fettsyresyntasen (lastingen går én gang). I kolesterolsyntesen (moduluke 15, tegnet nå)
    // står «×6» på den cytosoliske tiolasen og «×2» på isomerasen: der antallet ganger per
    // kolesterol endrer seg (`times` i content/pathways/cholesterol.yaml).
    const first = views.filter((v) => v.edge.showTimes)
    expect(first.map((v) => v.reaction.id).sort()).toEqual([
      'acetoacetyl-coa-thiolase-cytosolic',
      'acetyl-coa-carboxylase',
      'acyl-coa-dehydrogenase',
      'alanine-aminotransferase',
      'citrate-export',
      'fatty-acid-synthase-elongation',
      'gapdh',
      'glutamate-dehydrogenase',
      'glycerol-kinase',
      'isopentenyl-pyrophosphate-isomerase',
      'malate-export',
      'ribulose-5-phosphate-epimerase',
      'thiolase',
    ])
    const { edge } = view('gapdh')
    expect(edge.timesAt.y).toBeGreaterThan(edge.start.y)
    expect(edge.timesAt.y).toBeLessThan(edge.mid.y - 30)
    // Fargen bak tekst og buer følger rommet trinnet er tegnet i: cytosol for glykolysen,
    // matriks for PDH og ringen. Bare det som frakter noe over en membran uten å være
    // tegnet som et protein i den, står på membranen: pyruvatbæreren, og 2,4-dinitrofenol,
    // som bærer H⁺ rett gjennom lipidlaget. Et enzym som er tegnet i membranen (kompleks
    // I–IV, transportørene), har navnet sitt i rommet ved siden av og har egne tester i
    // tests/layout-membrane.test.ts.
    for (const v of views) {
      if (v.protein) {
        expect(v.onMembrane, v.reaction.id).toBe(false)
        continue
      }
      const carrier =
        v.reaction.id === 'pyruvate-carrier' ||
        v.reaction.id === 'dnp-uncoupling' ||
        // Eksporten går gjennom en kjernepore, i kjernehylsteret.
        v.reaction.compartment === 'nuclear-envelope'
      expect(v.onMembrane, v.reaction.id).toBe(carrier)
      // Rommet reaksjonen står i. Sitter enzymet i en membran med substrat og produkt i
      // samme rom (suksinatdehydrogenase), er det matriks.
      // Glukose-6-fosfatase står i ER-lumen, og fargen der følger cisternen. Lipidsyntesen og
      // glyserofosfolipidene (moduluke 15) skjer i ER-membranen uten å frakte noe over den:
      // sporene, navnene og buene står i cytosol.
      // Dihydroorotatdehydrogenase (moduluke 16) sitter også i den indre membranen, men
      // stoffene og sporet står i cytosol, i raden til pyrimidinsyntesen.
      // Proteinet som lages på translokonet (moduluke 18), ender i ER-lumen.
      const room =
        v.reaction.id === 'dihydroorotate-dehydrogenase'
          ? 'cytosol'
          : v.reaction.id === 'cotranslational-translocation'
            ? 'er-lumen'
            : ['cytosol', 'er-lumen', 'golgi-lumen', 'nucleus'].includes(v.reaction.compartment)
              ? v.reaction.compartment
              : v.reaction.compartment === 'er-membrane'
                ? 'cytosol'
                : 'matrix'
      expect(v.halo, v.reaction.id).toBe(
        carrier
          ? 'var(--compartment-membrane)'
          : `var(--compartment-${room}, var(--compartment-cytosol))`,
      )
    }
    // Suksinatdehydrogenase sitter i den indre membranen, men substrat og produkt er i
    // matriks, og trinnet er tegnet på ringen der.
    expect(view('succinate-dehydrogenase').reaction.compartment).toBe('imm')
    expect(view('succinate-dehydrogenase').onMembrane).toBe(false)
  })

  test('stubbene: retning fra layouten, og fargen bak pilspissen følger rommet den står i', () => {
    const ports = buildPortViews(graph, map)
    const inward = ports.filter((p) => p.port.dir === 'in').map((p) => p.port.toPathway)
    // Laktat og alanin kommer med blodet fra muskelen: stubbene er de to halvdelene av
    // organsamspillet (Cori-syklusen og glukose-alanin-syklusen), som ikke tegnes i cellen.
    // Stubben «fra blodet» til glukose er borte: glukoseopptaket (GLUT) er tegnet. Glutamin
    // kommer til leveren fra andre vev, og glutaminase frigjør NH₄⁺ i matriks (glutamintransporten
    // tegnes ikke i cellen).
    expect(inward.sort()).toEqual([
      'cori-cycle',
      'fructose-metabolism',
      'glucose-alanine-cycle',
      'glutamine-nitrogen-transport',
    ])
    expect(ports.some((p) => p.port.toPathway === 'membrane-transport')).toBe(false)
    // Stubben fra pyruvat til PDH er borte: der går det nå en ekte linje inn i mitokondriet.
    expect(ports.some((p) => p.port.toPathway === 'pyruvate-oxidation')).toBe(false)
    // En stubb som fører ut, østover fra urea i cytosol. (Stubben fra α-ketoglutarat til
    // aminosyrene sto her før aminosyremetabolismen ble tegnet.)
    const eastward = ports.find((p) => p.port.from === 'urea')
    expect(eastward?.port.toPathway).toBe('glutamine-nitrogen-transport')
    expect(eastward?.port.dir).toBe('out')
    expect(eastward?.angle).toBe(0)
    expect(eastward?.halo).toContain('--compartment-cytosol')
    // En stubb som fører inn, til NH₄⁺ i matriks: spissen står i matriks.
    const inMatrix = ports.find((p) => p.port.from === 'ammonium@matrix')
    expect(inMatrix?.port.dir).toBe('in')
    expect(inMatrix?.halo).toContain('--compartment-matrix')
    // En stubb som fører ut, mot sørvest fra 1,3-bisfosfoglyserat i cytosol. (Stubbene til
    // glykogen og til lipidsyntesen fra dihydroksyacetonfosfat sto her før glykogenmetabolismen
    // og lipidsyntesen ble tegnet.)
    const westward = ports.find((p) => p.port.toPathway === '2-3-bpg-shunt')
    expect(Math.round(westward?.angle ?? 0)).toBe(144)
    expect(westward?.halo).toContain('--compartment-cytosol')
    // Rammen med teksten står etter pilspissen, på bortsiden av stubben.
    expect(westward?.pill.x).toBeLessThan(-(westward?.pill.w ?? 0))
    expect(eastward?.pill.x).toBeGreaterThan(0)
    // Retningen følger med når layouten skrives ut igjen i layoutmodus.
    const layout = graph.layout.pathways.get('glycolysis')
    if (!layout) throw new Error('glykolysen har ingen layout')
    const yaml = layoutFileYaml(layout, {})
    // Én stubb inn (fra fruktose). Den fra blodet er borte (glukoseopptaket er tegnet).
    expect(yaml.match(/dir: in/g)).toHaveLength(1)
    expect(yaml).not.toContain('dir: out')
    expect(yaml).not.toContain('forkAt')
  })
})

describe('pilene på ringen, over membranene og i anaplerosen', () => {
  const { graph } = loadGraph()
  const map = computeLayout(graph)
  const views = buildEdgeViews(graph, map)
  const view = (id: string): EdgeView => {
    const found = views.find((v) => v.reaction.id === id)
    if (!found) throw new Error(`${id} er ikke tegnet`)
    return found
  }
  const ringViews = views.filter((v) => v.edge.pathway === 'tca-cycle')
  const ring = ringViews[0]?.edge.ring
  if (!ring) throw new Error('sitronsyresyklusen er ikke tegnet som ring')
  const fromCentre = (p: { x: number; y: number }) => Math.hypot(p.x - ring.x, p.y - ring.y)
  const centreOf = (box: { x: number; y: number; w: number; h: number }) => ({
    x: box.x + box.w / 2,
    y: box.y + box.h / 2,
  })
  /** Minste forskjell mellom to vinkler i grader. */
  const turn = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180)

  test('alle åtte trinn er buer, og hvert har pilsystemets hoder: ett eller to', () => {
    expect(ringViews).toHaveLength(8)
    for (const v of ringViews) {
      expect(v.edge.ring, v.reaction.id).toEqual(ring)
      expect(isStraight(v.edge.d), v.reaction.id).toBe(false)
      const kinds = v.heads.map((h) => h.kind)
      // Irreversibelt: ett stort hode ved produktet. Reversibelt: forhode og returhode.
      expect(kinds, v.reaction.id).toEqual(
        v.irreversible ? ['irreversible'] : ['forward', 'return'],
      )
      expect([v.heads[0].x, v.heads[0].y], v.reaction.id).toEqual([v.edge.end.x, v.edge.end.y])
      if (!v.irreversible) {
        expect([v.heads[1].x, v.heads[1].y], v.reaction.id).toEqual([
          v.edge.start.x,
          v.edge.start.y,
        ])
      }
      expect(v.multiple, v.reaction.id).toBe(false)
    }
    // De tre regulerte trinnene er de irreversible (innholdet), resten er reversible.
    expect(ringViews.filter((v) => v.irreversible).map((v) => v.edge.number)).toEqual([1, 3, 4])
  })

  test('hodene følger buen: de peker langs korden over den delen de dekker', () => {
    for (const v of ringViews) {
      const [forward, back] = v.heads
      const tangent = v.edge.end.angle
      const off = (step: ArrowStep) => turn(forward.angle[step], tangent)
      // Jo større hodet er i verden, jo mer av buen dekker det, og jo mer dreies det.
      expect(off('atom'), v.reaction.id).toBeGreaterThan(0)
      expect(off('atom'), v.reaction.id).toBeLessThan(off('near'))
      expect(off('near'), v.reaction.id).toBeLessThan(off('mid'))
      expect(off('mid'), v.reaction.id).toBeLessThan(off('compact'))
      expect(off('compact'), v.reaction.id).toBeLessThan(30)
      if (back) {
        // Returhodet peker motsatt vei av reiseretningen ved substratet.
        for (const step of ARROW_STEPS) {
          expect(turn(back.angle[step], v.edge.start.angle + 180), v.reaction.id).toBeLessThan(30)
        }
      }
      // Baksiden av hodet ligger på buen: hodet står ikke ut fra eller inn i ringen.
      for (const step of ARROW_STEPS) {
        const ls = STEP_LABEL_SCALE[step]
        const reach = trimWorld(v.shafts[0].end, step, ls)
        const neck = pathAnchor(v.edge.d, v.edge.length - reach)
        expect(Math.abs(fromCentre(neck) - ring.r), `${v.reaction.id} ${step}`).toBeLessThan(0.5)
      }
    }
  })

  test('det står igjen skaft mellom hodene på hvert trinn, også helt ute', () => {
    for (const v of [...ringViews, view('pyruvate-carrier'), view('pyruvate-dehydrogenase')]) {
      for (const step of ARROW_STEPS) {
        const ls = STEP_LABEL_SCALE[step]
        const trunk = v.shafts[0]
        const [from, to] = visibleRange(trunk.length, trunk.start, trunk.end, step, ls)
        expect(to - from, `${v.reaction.id} ${step}`).toBeGreaterThan(20)
      }
    }
  })

  test('sitratsyntase: acetyl-CoA løper inn uten eget hode, og deler hodet ved sitrat', () => {
    const cs = view('citrate-synthase')
    const { edge } = cs
    expect(edge.branches).toHaveLength(1)
    const [branch] = edge.branches
    expect(branch).toMatchObject({ node: 'acetyl-coa', role: 'substrate' })
    // Irreversibelt trinn med to substrater: ett hode, ved produktet.
    expect(cs.heads.map((h) => h.kind)).toEqual(['irreversible'])
    expect(cs.shafts).toHaveLength(2)
    // Grenen ender i samme hode som hovedsporet, og har ikke noe kutt ved acetyl-CoA.
    expect(cs.shafts[1].end).toEqual(cs.shafts[0].end)
    expect(cs.shafts[1].start).toEqual(NO_TRIM)
    expect(cs.shafts[1].own).toEqual([0, branch.length - branch.shared])
    // Grenen løper inn i sporets retning: like før sammenløpet ligger den tett på ringen.
    const before = pathAnchor(branch.d, branch.length - branch.shared - 8)
    expect(fromCentre(before)).toBeGreaterThan(ring.r)
    expect(fromCentre(before) - ring.r).toBeLessThan(3)
    // Etter sammenløpet er den oppå hovedsporet.
    const after = pathAnchor(branch.d, branch.length - branch.shared + 20)
    expect(Math.abs(fromCentre(after) - ring.r)).toBeLessThan(0.5)
    // Perlene på grenen går bare på dens egen del, ikke dobbelt på det felles sporet.
    const [trunkBeads, branchBeads] = beadPaths(cs, 'near', 1)
    expect(trunkBeads.length).toBeGreaterThan(0)
    expect(pathLength(branchBeads)).toBeLessThan(branch.length - branch.shared)
    // Glorien og treffflaten dekker både spor og gren.
    expect(cs.outline).toBe(`${edge.d} ${branch.d}`)
    expect(cs.centreBadge).toBe(false)
  })

  test('kofaktorbuene på ringen står utenfor, med fargefamilie fra innholdet', () => {
    const kinds = Object.fromEntries(ringViews.map((v) => [v.edge.number, v.arcKind]))
    // NAD⁺/NADH i trinn 3, 4 og 8 og FAD/FADH₂ i trinn 6 er redoks. GDP/GTP i trinn 5 er energi.
    expect(kinds).toEqual({
      1: 'other',
      2: 'other',
      3: 'redox',
      4: 'redox',
      5: 'energy',
      6: 'redox',
      7: 'other',
      8: 'redox',
    })
    for (const v of ringViews) {
      if (!v.arc) continue
      const touch = { x: v.edge.mid.x + v.arc.touch.x, y: v.edge.mid.y + v.arc.touch.y }
      expect(fromCentre(touch), v.reaction.id).toBeGreaterThan(ring.r)
      // Buen er en kurve med pilspiss, og begge halvdelene finnes.
      expect(v.arc.d.both, v.reaction.id).toMatch(/^M .* C .* C /)
    }
    expect(view('aconitase').arc).toBeNull()
    // PDH og pyruvatkarboksylase: redoks og energi.
    expect(view('pyruvate-dehydrogenase').arcKind).toBe('redox')
    expect(view('pyruvate-carboxylase').arcKind).toBe('energy')
  })

  test('trinnumrene står ved siden av buen i nivået «vei», på innsiden, og på buen lenger inne', () => {
    for (const v of ringViews) {
      for (const step of ['compact', 'mid'] as const) {
        const at = centreOf(badgeBox(v, step, STEP_LABEL_SCALE[step]))
        if (v.rateLimiting) {
          // Romben på det hastighetsbegrensende trinnet står alltid på sporet.
          expect(Math.abs(fromCentre(at) - ring.r), v.reaction.id).toBeLessThan(1)
        } else {
          const side = badgeSide(v.irreversible, v.multiple, step) * STEP_LABEL_SCALE[step]
          expect(side).toBeGreaterThan(0)
          expect(fromCentre(at), `${v.reaction.id} ${step}`).toBeLessThan(ring.r - side * 0.9)
        }
      }
      for (const step of ['near', 'atom'] as const) {
        expect(centreOf(badgeBox(v, step, 1)), v.reaction.id).toEqual({
          x: v.edge.mid.x,
          y: v.edge.mid.y,
        })
      }
    }
    expect(ringViews.filter((v) => v.rateLimiting).map((v) => v.edge.number)).toEqual([3])
  })

  test('transporten inn i mitokondriet: én rett, irreversibel pil med hodet i matriks', () => {
    const carrier = view('pyruvate-carrier')
    expect(isStraight(carrier.edge.d)).toBe(true)
    expect(carrier.heads.map((h) => h.kind)).toEqual(['irreversible'])
    expect(carrier.edge.to).toBe('pyruvate@matrix')
    const [head] = carrier.heads
    expect([head.x, head.y]).toEqual([carrier.edge.end.x, carrier.edge.end.y])
    for (const step of ARROW_STEPS) expect(head.angle[step]).toBe(0)
    expect(carrier.shafts[0].start).toEqual(NO_TRIM)
    // Trinnet står på membranen, og H⁺ går inn og ut i samme bue.
    expect(carrier.onMembrane).toBe(true)
    expect(carrier.halo).toBe('var(--compartment-membrane)')
    expect(carrier.arc).not.toBeNull()
    expect([carrier.inText, carrier.outText]).toEqual(['H⁺', 'H⁺'])
    // I nivået «vei» står trinnummeret ved siden av linjen, i samme x som på membranen.
    const mid = centreOf(badgeBox(carrier, 'mid', STEP_LABEL_SCALE.mid))
    expect(mid.x).toBeCloseTo(carrier.edge.mid.x)
    expect(Math.abs(mid.y - carrier.edge.mid.y)).toBeGreaterThan(10)
  })

  test('anaplerosen: linjen runder hjørnet og ender i ett hode som peker rett inn i oksaloacetat', () => {
    const pc = view('pyruvate-carboxylase')
    expect(pc.edge.d).toMatch(/ L .* C .* L /)
    expect(pc.heads.map((h) => h.kind)).toEqual(['irreversible'])
    const [head] = pc.heads
    expect([head.x, head.y]).toEqual([pc.edge.end.x, pc.edge.end.y])
    // Siste strekk er rett og vannrett, så hodet peker rett østover på alle trinn.
    for (const step of ARROW_STEPS) expect(head.angle[step]).toBeCloseTo(0)
    // Tre hoder møtes ikke i oksaloacetat (trinn 1 har ikke hode ved substratet), så
    // ingen av dem er forminsket.
    expect(head.factor).toBe(1)
    expect(view('malate-dehydrogenase').heads[0].factor).toBe(1)
  })
})

describe('tegnforklaringen', () => {
  test('en nøkkelpil har de samme hodene som kartet, med spissene i endepunktene', () => {
    const reversible = keyArrow(3, 81, 13)
    expect(reversible.heads.map((h) => h.kind)).toEqual(['forward', 'return'])
    expect(reversible.heads.map((h) => [h.x, h.angle.near, h.offset])).toEqual([
      [81, 0, 0],
      [3, 180, 0],
    ])
    expect(reversible.shafts[0]).toMatchObject({
      d: 'M 3 13 L 81 13',
      length: 78,
      start: headTrim('return', 0),
      end: headTrim('forward', 0),
    })
    const one = keyArrow(3, 81, 13, { irreversible: true, multiple: true })
    expect(one.heads.map((h) => h.kind)).toEqual(['doubleIrreversible'])
    expect(one.shafts[0].start).toEqual(NO_TRIM)
    const none = keyArrow(3, 81, 13, { flow: 'none' })
    expect(none.heads.map((h) => [h.kind, h.factor])).toEqual([
      ['forward', CROWDED_FACTOR],
      ['forward', CROWDED_FACTOR],
    ])
  })
})
