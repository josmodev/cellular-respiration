// Ren geometri for celletegningen. Ingen DOM her: alt er funksjoner fra tall til
// punktlister, så de kan enhetstestes.
//
// Konvensjoner:
//  - et punkt er [x, y] i verdensenheter, y øker nedover (som i layout/world.yaml)
//  - en lukket omriss-polygon går MED klokka på skjermen. Da peker normalen
//    (dy, -dx) UT av formen. `orient()` sørger for det.

export type Point = [number, number]
export type Bounds = [number, number, number, number]

export const TAU = Math.PI * 2

/** Liten, deterministisk tilfeldighetsgenerator (mulberry32), så tegningen er lik hver gang. */
export function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Catmull-Rom-kurve gjennom kontrollpunktene, som tett punktliste. */
export function spline(pts: readonly Point[], closed: boolean, step = 8): Point[] {
  const n = pts.length
  const out: Point[] = []
  const P = (i: number): Point =>
    closed ? pts[((i % n) + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]
  const segs = closed ? n : n - 1
  for (let i = 0; i < segs; i++) {
    const p0 = P(i - 1)
    const p1 = P(i)
    const p2 = P(i + 1)
    const p3 = P(i + 2)
    const m = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step))
    for (let j = 0; j < m; j++) {
      const t = j / m
      const t2 = t * t
      const t3 = t2 * t
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 *
        (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])])
    }
  }
  if (!closed) out.push([pts[n - 1][0], pts[n - 1][1]])
  return out
}

export function length(poly: readonly Point[], closed: boolean): number {
  let total = 0
  const n = poly.length
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = poly[i]
    const b = poly[(i + 1) % n]
    total += Math.hypot(b[0] - a[0], b[1] - a[1])
  }
  return total
}

/** Punkter med lik avstand langs kurven. Lukket: første punkt gjentas ikke. */
export function resample(poly: readonly Point[], closed: boolean, step: number): Point[] {
  const n = poly.length
  const total = length(poly, closed)
  const count = Math.max(closed ? 8 : 2, Math.round(total / step))
  const ds = total / (closed ? count : count - 1)
  const out: Point[] = []
  let seg = 0
  let acc = 0
  let a = poly[0]
  let b = poly[1 % n]
  let segLen = Math.hypot(b[0] - a[0], b[1] - a[1])
  for (let i = 0; i < count; i++) {
    const target = i * ds
    while (acc + segLen < target && seg < (closed ? n : n - 1) - 1) {
      acc += segLen
      seg++
      a = poly[seg]
      b = poly[(seg + 1) % n]
      segLen = Math.hypot(b[0] - a[0], b[1] - a[1])
    }
    const t = segLen > 0 ? Math.min(1, (target - acc) / segLen) : 0
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
  }
  return out
}

export function area(poly: readonly Point[]): number {
  let s = 0
  for (let i = 0, n = poly.length; i < n; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % n]
    s += a[0] * b[1] - b[0] * a[1]
  }
  return s / 2
}

/** Snur polygonen om nødvendig, slik at den går med klokka på skjermen (normalen peker ut). */
export function orient(poly: Point[]): Point[] {
  return area(poly) < 0 ? poly.slice().reverse() : poly
}

/** Enhetsnormal i hvert punkt (snitt av nabokantene). Peker ut for en lukket form. */
export function normals(poly: readonly Point[], closed: boolean): Point[] {
  const n = poly.length
  const out = new Array<Point>(n)
  for (let i = 0; i < n; i++) {
    const a = closed ? poly[(i - 1 + n) % n] : poly[Math.max(0, i - 1)]
    const b = closed ? poly[(i + 1) % n] : poly[Math.min(n - 1, i + 1)]
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const l = Math.hypot(dx, dy) || 1
    out[i] = [dy / l, -dx / l]
  }
  return out
}

/** Parallellforskyvning: positiv d er utover (langs normalen). */
export function offset(poly: readonly Point[], closed: boolean, d: number): Point[] {
  const nn = normals(poly, closed)
  return poly.map((p, i) => [p[0] + nn[i][0] * d, p[1] + nn[i][1] * d])
}

export function inside(p: Point, poly: readonly Point[]): boolean {
  let c = false
  for (let i = 0, n = poly.length, j = n - 1; i < n; j = i++) {
    const a = poly[i]
    const b = poly[j]
    if (
      a[1] > p[1] !== b[1] > p[1] &&
      p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]
    ) {
      c = !c
    }
  }
  return c
}

export function nearestIndex(poly: readonly Point[], p: Point): number {
  let best = 0
  let bd = Infinity
  for (let i = 0; i < poly.length; i++) {
    const dx = poly[i][0] - p[0]
    const dy = poly[i][1] - p[1]
    const d = dx * dx + dy * dy
    if (d < bd) {
      bd = d
      best = i
    }
  }
  return best
}

export interface BlobOptions {
  c: readonly [number, number]
  rx: number
  ry: number
  /** Grader. */
  rot?: number
  wobble?: number
  seed?: number
  /** Antall punkter. */
  n?: number
  lobes?: number
}

/**
 * Ellipse med myk, uregelmessig kant («håndtegnet»). Punkt i svarer til vinkelen
 * i / n · 360°, målt med klokka fra øst, slik at andre former kan legges i polare
 * koordinater rundt den (kjernehylster, ru ER).
 */
export function blob(o: BlobOptions): Point[] {
  const n = o.n || 360
  const rnd = rng(o.seed || 1)
  const harm: [number, number, number][] = []
  for (let k = 2; k <= (o.lobes || 5); k++) {
    harm.push([k, ((rnd() - 0.5) * 2 * (o.wobble || 0)) / (k - 1), rnd() * TAU])
  }
  const rot = ((o.rot || 0) * Math.PI) / 180
  const out: Point[] = []
  for (let i = 0; i < n; i++) {
    const th = (i / n) * TAU
    let f = 1
    for (const [k, a, ph] of harm) f += a * Math.cos(k * th + ph)
    const lx = Math.cos(th - rot) * o.rx * f
    const ly = Math.sin(th - rot) * o.ry * f
    out.push([
      o.c[0] + lx * Math.cos(rot) - ly * Math.sin(rot),
      o.c[1] + lx * Math.sin(rot) + ly * Math.cos(rot),
    ])
  }
  return out
}

/** Halv bredde: et tall, eller en funksjon av u = 0..1 langs senterlinjen. */
export type HalfWidth = number | ((u: number) => number)

/**
 * Omrisset av et «bånd» (en cisterne, en tubulus, en crista): senterlinjen blåst opp til
 * halv bredde hw, med runde ender. open = true gir en «finger» uten lokk i starten, til å
 * skjøte inn i en annen form. Returnerer punktene og u-verdien for hvert punkt (brukes
 * til å sette ribosomer bare på den ru delen av ER).
 */
export function ribbon(
  center: readonly Point[],
  hw: HalfWidth,
  open = false,
): { pts: Point[]; us: number[] } {
  const c = resample(center, false, 6)
  const n = c.length
  const nn = normals(c, false)
  const h = typeof hw === 'function' ? hw : () => hw
  const pts: Point[] = []
  const us: number[] = []
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1)
    const w = h(u)
    pts.push([c[i][0] + nn[i][0] * w, c[i][1] + nn[i][1] * w])
    us.push(u)
  }
  const cap = (p: Point, nrm: Point, w: number, sign: number, u: number) => {
    // fremover ved enden, bakover ved starten
    const tx = -nrm[1] * sign
    const ty = nrm[0] * sign
    const steps = Math.max(6, Math.round((Math.PI * w) / 6))
    for (let s = 1; s < steps; s++) {
      const a = (s / steps) * Math.PI
      pts.push([
        p[0] + w * (Math.cos(a) * nrm[0] * sign + Math.sin(a) * tx),
        p[1] + w * (Math.cos(a) * nrm[1] * sign + Math.sin(a) * ty),
      ])
      us.push(u)
    }
  }
  cap(c[n - 1], nn[n - 1], h(1), 1, 1)
  for (let i = n - 1; i >= 0; i--) {
    const u = i / (n - 1)
    const w = h(u)
    pts.push([c[i][0] - nn[i][0] * w, c[i][1] - nn[i][1] * w])
    us.push(u)
  }
  if (!open) cap(c[0], nn[0], h(0), -1, 0)
  return { pts, us }
}

/** Runder av hjørnet ved indeks i (lukket polygon) med en kvadratisk bue, bein = leg. */
function fillet(poly: Point[], i: number, leg: number): Point[] {
  const n = poly.length
  const walk = (dir: number): { k: number; pt: Point } => {
    let acc = 0
    let k = i
    for (let s = 0; s < n; s++) {
      const a = poly[(k + n) % n]
      const b = poly[(k + dir + n) % n]
      const d = Math.hypot(b[0] - a[0], b[1] - a[1])
      if (acc + d >= leg) {
        const t = (leg - acc) / (d || 1)
        return { k, pt: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] }
      }
      acc += d
      k += dir
    }
    return { k, pt: poly[(k + n) % n] }
  }
  const A = walk(-1)
  const B = walk(1)
  const C = poly[i]
  const arc: Point[] = []
  const steps = 10
  for (let s = 0; s <= steps; s++) {
    const t = s / steps
    const m = 1 - t
    arc.push([
      m * m * A.pt[0] + 2 * m * t * C[0] + t * t * B.pt[0],
      m * m * A.pt[1] + 2 * m * t * C[1] + t * t * B.pt[1],
    ])
  }
  // A.k er siste indeks som beholdes før buen, B.k + 1 den første etter
  return poly.slice(0, A.k).concat(arc, poly.slice(B.k + 1))
}

/**
 * Skjøter en finger inn i en lukket form. Senterlinjen starter litt utenfor skjøten.
 * mode 'notch': fingeren går INN i formen og skjærer et hakk (crista i matriks).
 * mode 'bud':   fingeren går UT av formen og blir en del av den (ru ER ut fra kjernehylsteret).
 * Hjørnene i skjøten rundes av, slik at membranen aldri får en knekk.
 *
 * Forutsetter at fingeren møter verten omtrent vinkelrett.
 */
export function splice(
  host: readonly Point[],
  center: readonly Point[],
  hw: HalfWidth,
  mode: 'notch' | 'bud',
  leg = 40,
): Point[] {
  const f = ribbon(center, hw, true).pts
  const keep = (p: Point) => (mode === 'notch' ? inside(p, host) : !inside(p, host))
  let s = 0
  let e = f.length - 1
  while (s < e && !keep(f[s])) s++
  while (e > s && !keep(f[e])) e--
  let F = f.slice(s, e + 1)
  const n = host.length
  const a = nearestIndex(host, F[0])
  const b = nearestIndex(host, F[F.length - 1])
  const rest: Point[] = []
  if ((b - a + n) % n < n / 2) {
    // vertens bit a..b fjernes; resten går fra b rundt til a
    for (let i = b; ; i = (i + 1) % n) {
      rest.push(host[i])
      if (i === a) break
    }
  } else {
    F = F.slice().reverse()
    for (let i = a; ; i = (i + 1) % n) {
      rest.push(host[i])
      if (i === b) break
    }
  }
  // legg fingeren midt i listen, så begge skjøtene er vanlige indekser
  const half = rest.length >> 1
  const head = rest.slice(half)
  const tail = rest.slice(0, half)
  let out = head.concat(F, tail)
  const j1 = head.length
  const j2 = head.length + F.length - 1
  out = fillet(out, j2, leg)
  out = fillet(out, j1, leg)
  return out
}

/** SVG-sti av en punktliste. Én desimal er nok: 0,1 verdensenhet er under en femtedels piksel helt inne. */
export function path(poly: readonly Point[], closed: boolean): string {
  let d = 'M'
  for (let i = 0; i < poly.length; i++) {
    d += (i ? ' ' : '') + poly[i][0].toFixed(1) + ' ' + poly[i][1].toFixed(1)
  }
  return d + (closed ? 'Z' : '')
}

export function bbox(poly: readonly Point[]): Bounds {
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const p of poly) {
    if (p[0] < x0) x0 = p[0]
    if (p[0] > x1) x1 = p[0]
    if (p[1] < y0) y0 = p[1]
    if (p[1] > y1) y1 = p[1]
  }
  return [x0, y0, x1, y1]
}

/** Avstand fra punkt p til linjestykket a-b. */
export function segDist(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const l2 = dx * dx + dy * dy
  let t = l2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0
  t = t < 0 ? 0 : t > 1 ? 1 : t
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t)
}

/**
 * Tynner ut en lukket punktliste (Ramer-Douglas-Peucker): punkter som ligger nærmere
 * enn tol fra linjen mellom naboene, fjernes. Brukes bare på det som skrives til SVG,
 * så rette strekk blir to punkter i stedet for hundre.
 */
export function simplify(pts: Point[], tol: number): Point[] {
  const n = pts.length
  if (n < 8) return pts
  let far = 0
  let fd = -1
  for (let i = 1; i < n; i++) {
    const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1])
    if (d > fd) {
      fd = d
      far = i
    }
  }
  const keep = new Uint8Array(n)
  keep[0] = keep[far] = 1
  const stack: [number, number][] = [
    [0, far],
    [far, n],
  ]
  for (let top = stack.pop(); top; top = stack.pop()) {
    const [a, b] = top
    const A = pts[a]
    const B = pts[b % n]
    let md = 0
    let mi = -1
    for (let i = a + 1; i < b; i++) {
      const d = segDist(pts[i], A, B)
      if (d > md) {
        md = d
        mi = i
      }
    }
    if (md > tol) {
      keep[mi] = 1
      stack.push([a, mi], [mi, b])
    }
  }
  return pts.filter((_, i) => keep[i])
}

export interface NetworkLine {
  /** Halv bredde på røret. */
  hw: number
  pts: readonly (readonly [number, number])[]
}

/**
 * Omrisset av et NETTVERK av rør (glatt ER): hver linje er en senterlinje med halv
 * bredde hw. Rørene smelter sammen der de møtes, med myke overganger (blend), og
 * maskene i nettet blir egne lukkede kurver. Regnes ut som nivåkurven til et
 * avstandsfelt (marching squares), så dataene bare er senterlinjene.
 * Returnerer en liste av lukkede punktlister: ytterkanten og ett omriss per maske.
 */
export function network(
  lines: readonly NetworkLine[],
  opts: { blend?: number; cell?: number } = {},
): Point[][] {
  // Uten linjer finnes det ikke noe felt å lete i (og ingen omsluttende boks).
  if (lines.length === 0) return []
  const k = opts.blend || 26
  const cell = opts.cell || 5
  const L = lines.map((l) => {
    const pts = spline(l.pts as Point[], false, 8)
    const b = bbox(pts)
    const m = l.hw + k + 2 * cell
    return { pts, hw: l.hw, box: [b[0] - m, b[1] - m, b[2] + m, b[3] + m] as Bounds }
  })
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const l of L) {
    x0 = Math.min(x0, l.box[0])
    y0 = Math.min(y0, l.box[1])
    x1 = Math.max(x1, l.box[2])
    y1 = Math.max(y1, l.box[3])
  }
  const nx = Math.ceil((x1 - x0) / cell)
  const ny = Math.ceil((y1 - y0) / cell)
  const W = nx + 1
  // Feltet: for hver linje avstanden til nærmeste linjestykke (bare regnet ut i en
  // stripe rundt linjen), og så myk minste verdi på tvers av linjene. Den myke
  // minste verdien runder av krokene der to rør møtes.
  const F = new Float32Array(W * (ny + 1)).fill(1e3)
  const D = new Float32Array(W * (ny + 1))
  for (const l of L) {
    D.fill(1e3)
    const reach = l.hw + k + 2 * cell
    for (let s = 0; s < l.pts.length - 1; s++) {
      const a = l.pts[s]
      const b = l.pts[s + 1]
      const i0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - reach - x0) / cell))
      const i1 = Math.min(nx, Math.ceil((Math.max(a[0], b[0]) + reach - x0) / cell))
      const j0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - reach - y0) / cell))
      const j1 = Math.min(ny, Math.ceil((Math.max(a[1], b[1]) + reach - y0) / cell))
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const d = segDist([x0 + i * cell, y0 + j * cell], a, b) - l.hw
          if (d < D[j * W + i]) D[j * W + i] = d
        }
      }
    }
    for (let q = 0; q < F.length; q++) {
      const d = D[q]
      if (d >= 1e3) continue
      const f = F[q]
      if (f >= 1e3) F[q] = d
      else {
        const h = Math.max(k - Math.abs(f - d), 0) / k
        F[q] = Math.min(f, d) - h * h * k * 0.25
      }
    }
  }
  // marching squares: kantene får et heltall som id, og hver krysset kant har to naboer
  const link = new Map<number, number[]>()
  const join = (a: number, b: number) => {
    for (const [u, v] of [
      [a, b],
      [b, a],
    ]) {
      const l = link.get(u)
      if (l) l.push(v)
      else link.set(u, [v])
    }
  }
  const H = (i: number, j: number) => 2 * (j * W + i)
  const V = (i: number, j: number) => 2 * (j * W + i) + 1
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = F[j * W + i] < 0
      const b = F[j * W + i + 1] < 0
      const c = F[(j + 1) * W + i + 1] < 0
      const d = F[(j + 1) * W + i] < 0
      const top = a !== b
      const right = b !== c
      const bottom = d !== c
      const left = a !== d
      const count = Number(top) + Number(right) + Number(bottom) + Number(left)
      if (count === 2) {
        const e: number[] = []
        if (top) e.push(H(i, j))
        if (right) e.push(V(i + 1, j))
        if (bottom) e.push(H(i, j + 1))
        if (left) e.push(V(i, j))
        join(e[0], e[1])
      } else if (count === 4) {
        const mid =
          (F[j * W + i] + F[j * W + i + 1] + F[(j + 1) * W + i + 1] + F[(j + 1) * W + i]) / 4 < 0
        if (a === mid) {
          join(H(i, j), V(i + 1, j))
          join(H(i, j + 1), V(i, j))
        } else {
          join(H(i, j), V(i, j))
          join(V(i + 1, j), H(i, j + 1))
        }
      }
    }
  }
  const point = (id: number): Point => {
    const vert = id & 1
    const q = id >> 1
    const i = q % W
    const j = (q - i) / W
    const f0 = F[j * W + i]
    const f1 = vert ? F[(j + 1) * W + i] : F[j * W + i + 1]
    const t = f0 / (f0 - f1)
    return vert ? [x0 + i * cell, y0 + (j + t) * cell] : [x0 + (i + t) * cell, y0 + j * cell]
  }
  const seen = new Set<number>()
  const loops: Point[][] = []
  for (const start of link.keys()) {
    if (seen.has(start)) continue
    const loop: Point[] = []
    let prev = -1
    let cur = start
    while (!seen.has(cur)) {
      seen.add(cur)
      loop.push(point(cur))
      const nb = link.get(cur) ?? []
      const next = nb[0] === prev ? nb[1] : nb[0]
      prev = cur
      cur = next
    }
    if (loop.length < 8) continue
    // jevn ut rutenettet: lik avstand, så fire runder glatting
    let pts = resample(loop, true, 6)
    for (let r = 0; r < 4; r++) {
      const m = pts.length
      const src = pts
      pts = src.map((p, i) => {
        const a = src[(i - 1 + m) % m]
        const b = src[(i + 1) % m]
        return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4]
      })
    }
    loops.push(pts)
  }
  return loops
}

/** Minste krumningsradius langs en lukket punktliste (målt over ±span punkter). */
export function minRadius(pts: readonly Point[], span = 2): { r: number; at: Point } {
  const n = pts.length
  const nn = normals(pts, true)
  let min = Infinity
  let at = 0
  for (let i = 0; i < n; i++) {
    const a = nn[(i - span + n) % n]
    const b = nn[(i + span) % n]
    const turn = Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]))
    let len = 0
    for (let s = -span; s < span; s++) {
      const p = pts[(i + s + n) % n]
      const q = pts[(i + s + 1 + n) % n]
      len += Math.hypot(q[0] - p[0], q[1] - p[1])
    }
    const r = turn > 1e-6 ? len / turn : Infinity
    if (r < min) {
      min = r
      at = i
    }
  }
  return { r: min, at: pts[at] }
}
