// Flettingen av fremdrift fra to enheter (src/quiz/progressMerge.ts): regelen felt for felt,
// at den er kommutativ og idempotent, og at ingen side mister registrert øving.
import { describe, expect, test } from 'vitest'
import {
  emptyProgress,
  MAX_DAYS,
  parseProgress,
  type Progress,
  recordAnswers,
  recordJourney,
  recordSet,
  serializeProgress,
  withSettings,
} from '../src/quiz/progress'
import {
  canonicalJson,
  hasSyncData,
  mergeCard,
  mergeProgress,
  syncHash,
  toSyncData,
} from '../src/quiz/progressMerge'
import { MAX_HISTORY, MAX_SET_RESULTS } from '../src/quiz/progressSchema'
import type { SrsState } from '../src/quiz/scheduler'

/** Det som synkes, som tekst (innstillingene er utenfor). */
/** Fast «nå» for flettingen (en vurdering mer enn ett døgn etter den regnes som fremtid). */
const NOW = new Date('2026-11-23T12:00:00Z')
const merge = (a: Progress, b: Progress): Progress => mergeProgress(a, b, NOW)

const data = (progress: Progress): string => canonicalJson(toSyncData(progress))

/** Slik fremdriften ser ut etter lagring og lesing (normalisert). */
const normal = (progress: Progress): Progress => parseProgress(serializeProgress(progress)).progress

function card(overrides: Partial<SrsState> = {}): SrsState {
  return {
    due: '2026-11-25T08:00:00.000Z',
    stability: 3,
    difficulty: 5,
    scheduledDays: 2,
    reps: 2,
    lapses: 0,
    learningSteps: 0,
    phase: 'review',
    lastReview: '2026-11-23T08:00:00.000Z',
    ...overrides,
  }
}

/* ---------- tilfeldig fremdrift (deterministisk) ---------- */

function rng(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 0x1_0000_0000
  }
}

const DAYS = ['2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23']
const KEYS = ['q:q-pfk1', 'q:q-hk', 'card:enzyme-of:pfk1', 'map:name:atp', 'hub:g6p']

function randomProgress(seed: number): Progress {
  const r = rng(seed)
  const pick = <T>(list: readonly T[]): T => list[Math.floor(r() * list.length)]
  const p = emptyProgress()
  for (const key of KEYS) {
    if (r() < 0.3) continue
    const history = DAYS.filter(() => r() < 0.5).map((d) => ({ d, s: pick([0, 0.5, 1]) }))
    if (history.length === 0) continue
    p.results[key] = {
      n: history.length + Math.floor(r() * 3),
      history,
      ...(r() < 0.3 ? { full: pick(DAYS) } : {}),
      ...(r() < 0.3 ? { shown: pick(DAYS) } : {}),
    }
    if (r() < 0.8) {
      p.cards[key] = card({
        lastReview: `${pick(DAYS)}T0${Math.floor(r() * 9)}:00:00.000Z`,
        reps: Math.floor(r() * 5),
        stability: Math.round(r() * 100) / 10,
      })
    }
  }
  for (const area of ['area-glycolysis', 'area-tca']) {
    if (r() < 0.4) continue
    p.stairs[area] = {
      passed: r() < 0.5 ? { '1': pick(DAYS) } : { '1': pick(DAYS), '2': pick(DAYS) },
      ...(r() < 0.5 ? { round: { '2': pick(['A', 'B', 'C'] as const) } } : {}),
      ...(r() < 0.5 ? { seen: pick(DAYS) } : {}),
      ...(r() < 0.3 ? { example: { '3': pick(DAYS) } } : {}),
    }
  }
  if (r() < 0.6) {
    p.sets['set-a'] = DAYS.filter(() => r() < 0.3).map((d) => ({
      d,
      points: Math.floor(r() * 10),
      max: 10,
    }))
    if (p.sets['set-a'].length === 0) delete p.sets['set-a']
  }
  for (const step of ['journey:glucose:hk', 'journey:glucose:pfk1']) {
    if (r() < 0.5) p.journey[step] = { d: pick(DAYS), ok: r() < 0.5 }
  }
  for (const d of DAYS) {
    if (r() < 0.5) {
      p.days[d] = {
        done: Math.floor(r() * 30),
        newCards: Math.floor(r() * 5),
        goal: 20,
        ...(r() < 0.5 ? { min: Math.floor(r() * 20) } : {}),
      }
    }
  }
  if (r() < 0.3) p.milestones['q:first'] = pick(DAYS)
  p.settings = { ...p.settings, dailyGoal: pick([10, 20, 30]) }
  return normal(p)
}

const SEEDS = Array.from({ length: 60 }, (_, i) => i * 7919 + 1)

describe('fletting: algebra', () => {
  test('kommutativ (det som synkes er likt begge veier)', () => {
    for (const seed of SEEDS) {
      const a = randomProgress(seed)
      const b = randomProgress(seed + 1)
      expect(data(merge(a, b)), `frø ${seed}`).toBe(data(merge(b, a)))
    }
  })

  test('idempotent: flettet med seg selv er uendret, og å flette inn det samme igjen endrer ingenting', () => {
    for (const seed of SEEDS) {
      const a = randomProgress(seed)
      const b = randomProgress(seed + 1)
      expect(data(merge(a, a))).toBe(data(a))
      const ab = merge(a, b)
      expect(data(merge(ab, b))).toBe(data(ab))
      expect(data(merge(ab, a))).toBe(data(ab))
      expect(data(merge(ab, ab))).toBe(data(ab))
    }
  })

  test('assosiativ: tre enheter gir samme svar uansett rekkefølge', () => {
    for (const seed of SEEDS.slice(0, 30)) {
      const [a, b, c] = [randomProgress(seed), randomProgress(seed + 1), randomProgress(seed + 2)]
      expect(data(merge(merge(a, b), c))).toBe(data(merge(a, merge(b, c))))
    }
  })

  test('resultatet er gyldig fremdrift: lagret og lest igjen er det uendret', () => {
    for (const seed of SEEDS) {
      const merged = merge(randomProgress(seed), randomProgress(seed + 1))
      const parsed = parseProgress(serializeProgress(merged))
      expect(parsed.status, `frø ${seed}`).toBe('ok')
      expect(data(parsed.progress)).toBe(data(merged))
    }
  })

  test('innstillingene er alltid de lokale', () => {
    const local = withSettings(emptyProgress(), { dailyGoal: 50, uptoWeek: 14 })
    const remote = withSettings(emptyProgress(), { dailyGoal: 10, uptoWeek: 3 })
    expect(merge(local, remote).settings).toEqual(local.settings)
    expect(merge(remote, local).settings).toEqual(remote.settings)
  })
})

describe('fletting: ingen side mister registrert øving', () => {
  test('hver dag med forsøk, hvert kort, hvert reisesteg og hver dagslogg står', () => {
    for (const seed of SEEDS) {
      const a = randomProgress(seed)
      const b = randomProgress(seed + 1)
      const m = merge(a, b)
      for (const side of [a, b]) {
        for (const [key, result] of Object.entries(side.results)) {
          const days = m.results[key].history.map((attempt) => attempt.d)
          const kept = result.history.map((x) => x.d).filter((d) => d >= days[0])
          expect(days).toEqual(expect.arrayContaining(kept))
          expect(m.results[key].n).toBeGreaterThanOrEqual(result.n)
        }
        for (const key of Object.keys(side.cards)) expect(m.cards[key]).toBeDefined()
        for (const key of Object.keys(side.journey)) expect(m.journey[key]).toBeDefined()
        for (const [day, log] of Object.entries(side.days)) {
          expect(m.days[day].done).toBeGreaterThanOrEqual(log.done)
          expect(m.days[day].newCards).toBeGreaterThanOrEqual(log.newCards)
          expect(m.days[day].min ?? 0).toBeGreaterThanOrEqual(log.min ?? 0)
        }
        for (const [area, stair] of Object.entries(side.stairs)) {
          for (const step of ['1', '2', '3', '4'] as const) {
            if (stair.passed[step])
              expect(m.stairs[area].passed[step]! <= stair.passed[step]!).toBe(true)
          }
        }
      }
    }
  })

  test('øving fra to enheter hver for seg (uten nett) havner begge steder', () => {
    const base = recordAnswers(emptyProgress(), { 'q:q-pfk1': 1 }, new Date('2026-11-20T10:00'))
    const phone = recordAnswers(base, { 'q:q-hk': 0.5 }, new Date('2026-11-22T10:00'))
    const laptop = recordAnswers(base, { 'q:q-gapdh': 1 }, new Date('2026-11-23T10:00'))
    const merged = merge(phone, laptop)
    expect(Object.keys(merged.results).sort()).toEqual(['q:q-gapdh', 'q:q-hk', 'q:q-pfk1'])
    expect(Object.keys(merged.cards).sort()).toEqual(['q:q-gapdh', 'q:q-hk', 'q:q-pfk1'])
    expect(merged.days['2026-11-22'].done).toBe(1)
    expect(merged.days['2026-11-23'].done).toBe(1)
  })
})

describe('fletting: regelen felt for felt', () => {
  test('results: union av dager, laveste andel samme dag, største n, tidligste full, seneste shown', () => {
    const a = emptyProgress()
    const b = emptyProgress()
    a.results['map:name:atp'] = {
      n: 5,
      history: [
        { d: '2026-11-20', s: 1 },
        { d: '2026-11-22', s: 1 },
      ],
      full: '2026-11-22',
      shown: '2026-11-20',
    }
    b.results['map:name:atp'] = {
      n: 2,
      history: [
        { d: '2026-11-21', s: 0.5 },
        { d: '2026-11-22', s: 0.5 },
      ],
      full: '2026-11-21',
      shown: '2026-11-23',
    }
    expect(merge(a, b).results['map:name:atp']).toEqual({
      n: 5,
      history: [
        { d: '2026-11-20', s: 1 },
        { d: '2026-11-21', s: 0.5 },
        { d: '2026-11-22', s: 0.5 },
      ],
      full: '2026-11-21',
      shown: '2026-11-23',
    })
  })

  test('results: høyst MAX_HISTORY dager, de siste; n minst antall dager', () => {
    const a = emptyProgress()
    const b = emptyProgress()
    const days = Array.from({ length: 10 }, (_, i) => `2026-11-${String(10 + i).padStart(2, '0')}`)
    a.results['q:x'] = {
      n: 5,
      history: days.filter((_, i) => i % 2 === 0).map((d) => ({ d, s: 1 })),
    }
    b.results['q:x'] = {
      n: 5,
      history: days.filter((_, i) => i % 2 === 1).map((d) => ({ d, s: 1 })),
    }
    const merged = merge(normal(a), normal(b)).results['q:x']
    expect(merged.history.map((x) => x.d)).toEqual(days.slice(-MAX_HISTORY))
    expect(merged.n).toBe(MAX_HISTORY)
  })

  test('cards: den nyeste vurderingen vinner, uansett side', () => {
    const old = card({ lastReview: '2026-11-20T08:00:00.000Z', stability: 1 })
    const fresh = card({ lastReview: '2026-11-22T08:00:00.000Z', stability: 9 })
    expect(mergeCard(old, fresh)).toBe(fresh)
    expect(mergeCard(fresh, old)).toBe(fresh)
  })

  test('cards: likt tidspunkt → flest reps, så tidligst forfall (hentet frem), så teksten', () => {
    const a = card({ reps: 3 })
    const b = card({ reps: 4 })
    expect(mergeCard(a, b)).toBe(b)
    const pulled = card({ due: '2026-11-23T09:00:00.000Z' })
    expect(mergeCard(card(), pulled)).toBe(pulled)
    expect(mergeCard(pulled, card())).toBe(pulled)
    const x = card({ stability: 1 })
    const y = card({ stability: 2 })
    expect(mergeCard(x, y)).toBe(mergeCard(y, x))
  })

  test('cards: et kort uten lastReview taper mot ett med', () => {
    const none = card({ lastReview: undefined, reps: 9 })
    const some = card()
    expect(mergeCard(none, some)).toBe(some)
  })

  test('stairs: tidligste bestått, høyeste runde, seneste sett/forhåndstest/eksempel', () => {
    const a = emptyProgress()
    const b = emptyProgress()
    a.stairs['area-tca'] = {
      passed: { '1': '2026-11-20', '2': '2026-11-22' },
      round: { '2': 'C', '3': 'A' },
      seen: '2026-11-19',
      example: { '3': '2026-11-21' },
    }
    b.stairs['area-tca'] = {
      passed: { '1': '2026-11-21', '3': '2026-11-23' },
      round: { '3': 'B' },
      seen: '2026-11-22',
      pretest: '2026-11-18',
    }
    expect(merge(a, b).stairs['area-tca']).toEqual({
      passed: { '1': '2026-11-20', '2': '2026-11-22', '3': '2026-11-23' },
      round: { '2': 'C', '3': 'B' },
      seen: '2026-11-22',
      pretest: '2026-11-18',
      example: { '3': '2026-11-21' },
    })
  })

  test('sets: union, like resultater én gang, sortert etter dag, de siste MAX_SET_RESULTS', () => {
    let a = emptyProgress()
    let b = emptyProgress()
    a = recordSet(a, 'set-a', { points: 5, max: 10 }, new Date('2026-11-20T10:00'))
    b = recordSet(b, 'set-a', { points: 5, max: 10 }, new Date('2026-11-20T10:00'))
    b = recordSet(b, 'set-a', { points: 7, max: 10 }, new Date('2026-11-21T10:00'))
    expect(merge(a, b).sets['set-a']).toEqual([
      { d: '2026-11-20', points: 5, max: 10 },
      { d: '2026-11-21', points: 7, max: 10 },
    ])
    for (let i = 0; i < 8; i += 1) {
      a = recordSet(a, 'set-b', { points: i, max: 10 }, new Date(`2026-11-${10 + i}T10:00`))
    }
    expect(merge(a, b).sets['set-b']).toHaveLength(MAX_SET_RESULTS)
    expect(merge(a, b).sets['set-b'].at(-1)?.points).toBe(7)
  })

  test('journey: seneste dag vinner; samme dag med ulikt svar → «Kunne det ikke»', () => {
    const key = 'journey:glucose:hk'
    const yes = recordJourney(emptyProgress(), key, true, new Date('2026-11-22T10:00'))
    const no = recordJourney(emptyProgress(), key, false, new Date('2026-11-22T12:00'))
    const later = recordJourney(emptyProgress(), key, true, new Date('2026-11-23T10:00'))
    expect(merge(yes, no).journey[key]).toEqual({ d: '2026-11-22', ok: false })
    expect(merge(no, yes).journey[key]).toEqual({ d: '2026-11-22', ok: false })
    expect(merge(no, later).journey[key]).toEqual({ d: '2026-11-23', ok: true })
  })

  test('days: største per felt; høyst MAX_DAYS dager', () => {
    const a = emptyProgress()
    const b = emptyProgress()
    a.days['2026-11-23'] = { done: 12, newCards: 1, goal: 20 }
    b.days['2026-11-23'] = { done: 8, newCards: 4, goal: 30, min: 7 }
    expect(merge(a, b).days['2026-11-23']).toEqual({
      done: 12,
      newCards: 4,
      goal: 30,
      min: 7,
    })
    const start = new Date('2025-01-01T12:00').getTime()
    for (let i = 0; i < MAX_DAYS; i += 1) {
      const day = new Date(start + i * 86_400_000).toISOString().slice(0, 10)
      ;(i % 2 === 0 ? a : b).days[day] = { done: 1, newCards: 0, goal: 20 }
    }
    expect(Object.keys(merge(a, b).days)).toHaveLength(MAX_DAYS)
  })

  test('milestones: tidligste dag', () => {
    const a = emptyProgress()
    const b = emptyProgress()
    a.milestones['q:first'] = '2026-11-22'
    b.milestones['q:first'] = '2026-11-20'
    expect(merge(a, b).milestones['q:first']).toBe('2026-11-20')
  })

  test('egne nøkler som «constructor» og «__proto__» er vanlige nøkler', () => {
    const a = emptyProgress()
    a.stairs['constructor'] = { passed: { '1': '2026-11-20' } }
    const merged = merge(a, emptyProgress())
    expect(merged.stairs['constructor']).toEqual({ passed: { '1': '2026-11-20' } })
    expect(Object.getPrototypeOf(merged.stairs)).toBe(Object.prototype)
  })
})

describe('det som synkes', () => {
  test('innstillingene er ikke med, og fingeravtrykket endres ikke av dem', () => {
    const p = recordAnswers(emptyProgress(), { 'q:q-pfk1': 1 }, new Date('2026-11-23T10:00'))
    expect(toSyncData(p)).not.toHaveProperty('settings')
    expect(syncHash(withSettings(p, { dailyGoal: 50 }))).toBe(syncHash(p))
    expect(syncHash(recordAnswers(p, { 'q:q-hk': 1 }, new Date('2026-11-23T11:00')))).not.toBe(
      syncHash(p),
    )
  })

  test('canonicalJson er uavhengig av nøkkelrekkefølgen', () => {
    expect(canonicalJson({ b: 1, a: { d: [1, { y: 2, x: 1 }], c: undefined } })).toBe(
      '{"a":{"d":[1,{"x":1,"y":2}]},"b":1}',
    )
  })

  test('hasSyncData: tom fremdrift med bare innstillinger har ingenting', () => {
    expect(hasSyncData(withSettings(emptyProgress(), { dailyGoal: 50 }))).toBe(false)
    expect(hasSyncData(recordAnswers(emptyProgress(), { 'q:a': 1 }, new Date()))).toBe(true)
  })
})

describe('sets: deterministisk og idempotent, rekkefølgen innen en dag står', () => {
  const r = (d: string, points: number, minutes?: number) => ({
    d,
    points,
    max: 10,
    ...(minutes !== undefined ? { minutes } : {}),
  })
  const withSets = (list: ReturnType<typeof r>[]) => ({ ...emptyProgress(), sets: { s: list } })

  test('to resultater samme dag på én enhet: «siste resultat» er det samme etter fletting', () => {
    const phone = withSets([r('2026-11-20', 8), r('2026-11-20', 3)])
    const server = withSets([r('2026-11-19', 1)])
    expect(merge(phone, emptyProgress()).sets.s.at(-1)?.points).toBe(3)
    expect(merge(phone, server).sets.s.map((x) => x.points)).toEqual([1, 8, 3])
    expect(merge(server, phone).sets.s.map((x) => x.points)).toEqual([1, 8, 3])
    // Og igjen med det flettede (tjeneren har nå alt): uendret.
    const m = merge(phone, server)
    expect(merge(m, phone)).toEqual(m)
    expect(merge(m, m)).toEqual(m)
  })

  test('listen normaliseres også når den bare finnes på én side', () => {
    const odd = withSets([r('2026-11-21', 4), r('2026-11-20', 8), r('2026-11-21', 4)])
    const m = merge(odd, emptyProgress())
    expect(m.sets.s).toEqual([r('2026-11-20', 8), r('2026-11-21', 4)])
    expect(merge(m, m)).toEqual(m)
    expect(data(merge(emptyProgress(), odd))).toBe(data(m))
  })

  test('ulike resultater samme dag på to enheter: samme rekkefølge uansett hvem som fletter', () => {
    const a = withSets([r('2026-11-20', 8)])
    const b = withSets([r('2026-11-20', 3)])
    expect(merge(a, b).sets.s).toEqual(merge(b, a).sets.s)
    expect(merge(a, b).sets.s).toHaveLength(2)
  })

  test('KJENT BEGRENSNING: to helt like resultater samme dag blir ett (de har ingen id)', () => {
    const a = withSets([r('2026-11-20', 5), r('2026-11-20', 5)])
    expect(merge(a, a).sets.s).toEqual([r('2026-11-20', 5)])
  })

  test('egenskaper over mange samme-dag-tilfeller: kommutativ, idempotent og absorberende', () => {
    const random = rng(7)
    const pick = <T>(xs: readonly T[]): T => xs[Math.floor(random() * xs.length)]
    const gen = () =>
      withSets(
        Array.from({ length: Math.floor(random() * 7) }, () =>
          r(
            pick(['2026-11-19', '2026-11-20', '2026-11-21']),
            pick([3, 5, 8]),
            pick([undefined, 10]),
          ),
        ),
      )
    for (let i = 0; i < 2000; i += 1) {
      const [a, b] = [gen(), gen()]
      const m = merge(a, b)
      expect(data(m), `nr. ${i}`).toBe(data(merge(b, a)))
      expect(data(merge(m, m)), `nr. ${i}`).toBe(data(m))
      expect(data(merge(m, a)), `nr. ${i}`).toBe(data(m))
      expect(data(merge(m, b)), `nr. ${i}`).toBe(data(m))
      expect(m.sets.s?.length ?? 0).toBeLessThanOrEqual(MAX_SET_RESULTS)
    }
  })
})

describe('klokker: ingen dato skrives om, en vurdering fra fremtiden taper bare mot en ekte', () => {
  const future = card({
    due: '2027-03-05T00:00:00.000Z',
    reps: 1,
    lastReview: '2027-03-01T00:00:00.000Z',
  })
  const real = card({
    due: '2026-12-20T00:00:00.000Z',
    reps: 9,
    lastReview: '2026-11-20T00:00:00.000Z',
  })

  test('en vurdering datert 2027 taper mot en ekte, og ingen av dem endres', () => {
    const wrong = { ...emptyProgress(), cards: { 'q:x': future } }
    const right = { ...emptyProgress(), cards: { 'q:x': real } }
    expect(merge(right, wrong).cards['q:x']).toEqual(real)
    expect(merge(wrong, right).cards['q:x']).toEqual(real)
    // Når tiden har nådd 2027, er det en vanlig vurdering igjen, og den nyeste vinner.
    expect(mergeProgress(right, wrong, new Date('2027-03-01T12:00:00Z')).cards['q:x']).toEqual(
      future,
    )
  })

  test('begge i fremtiden, eller bare én versjon: vanlig regel, ingenting klippes', () => {
    const later = card({ reps: 2, lastReview: '2027-04-01T00:00:00.000Z' })
    const a = { ...emptyProgress(), cards: { 'q:x': future } }
    const b = { ...emptyProgress(), cards: { 'q:x': later } }
    expect(merge(a, b).cards['q:x']).toEqual(later)
    expect(merge(a, emptyProgress()).cards['q:x']).toEqual(future)
  })

  test('en vurdering fra fremtiden vinner over et kort uten vurdering (den taper bare mot en ekte)', () => {
    const unreviewed = card({ reps: 0, lastReview: undefined })
    const a = { ...emptyProgress(), cards: { 'q:x': future } }
    const b = { ...emptyProgress(), cards: { 'q:x': unreviewed } }
    expect(merge(a, b).cards['q:x']).toEqual(future)
  })

  test('dager i fremtiden står som de er (historikk, dagslogg, reise, trapp)', () => {
    const wrong = emptyProgress()
    wrong.results['q:x'] = { n: 1, history: [{ d: '2027-03-01', s: 0 }] }
    wrong.days['2027-03-01'] = { done: 5, newCards: 0, goal: 20 }
    wrong.journey['journey:a:b'] = { d: '2027-03-01', ok: true }
    wrong.stairs['area-x'] = { passed: { '1': '2027-03-01' } }
    const right = emptyProgress()
    right.results['q:x'] = { n: 1, history: [{ d: '2026-11-20', s: 1 }] }
    const m = merge(right, wrong)
    expect(m.results['q:x'].history).toEqual([
      { d: '2026-11-20', s: 1 },
      { d: '2027-03-01', s: 0 },
    ])
    expect(Object.keys(m.days)).toEqual(['2027-03-01'])
    expect(m.journey['journey:a:b'].d).toBe('2027-03-01')
    expect(m.stairs['area-x'].passed['1']).toBe('2027-03-01')
  })

  test('innenfor ett døgn frem (tidssoner) er det en vanlig vurdering', () => {
    const soon = card({ reps: 1, lastReview: '2026-11-24T08:00:00.000Z' })
    const a = { ...emptyProgress(), cards: { 'q:x': soon } }
    const b = { ...emptyProgress(), cards: { 'q:x': real } }
    expect(merge(a, b).cards['q:x']).toEqual(soon)
  })

  /** Tilfeldig fremdrift der noen kort og dager ligger i fremtiden (klokke foran). */
  function withFuture(seed: number): Progress {
    const p = randomProgress(seed)
    const r = rng(seed * 31 + 7)
    for (const [key, c] of Object.entries(p.cards)) {
      if (r() < 0.4) {
        p.cards[key] = {
          ...c,
          lastReview: `2027-0${1 + Math.floor(r() * 3)}-01T00:00:00.000Z`,
        }
      }
    }
    for (const result of Object.values(p.results)) {
      if (r() < 0.3) result.history = [...result.history, { d: '2027-02-01', s: 1 }].slice(-6)
    }
    if (r() < 0.3) p.days['2027-02-01'] = { done: 3, newCards: 0, goal: 20 }
    return normal(p)
  }

  test('egenskaper for en gitt now: kommutativ, idempotent, absorberende, assosiativ for kort', () => {
    for (const seed of SEEDS) {
      const a = withFuture(seed)
      const b = withFuture(seed + 1)
      const c = withFuture(seed + 2)
      const ab = merge(a, b)
      expect(data(ab), `frø ${seed}`).toBe(data(merge(b, a)))
      expect(data(merge(a, a))).toBe(data(a))
      expect(data(merge(ab, ab))).toBe(data(ab))
      expect(data(merge(ab, a))).toBe(data(ab))
      expect(data(merge(ab, b))).toBe(data(ab))
      expect(data(merge(a, ab))).toBe(data(ab))
      expect(canonicalJson(merge(ab, c).cards)).toBe(canonicalJson(merge(a, merge(b, c)).cards))
    }
  })

  test('ren fletting: hvert kort i svaret er nøyaktig ett av kortene som kom inn, og hver dag fantes', () => {
    for (const seed of SEEDS) {
      const a = withFuture(seed)
      const b = withFuture(seed + 1)
      const m = merge(a, b)
      for (const [key, c] of Object.entries(m.cards)) {
        const inputs = [a.cards[key], b.cards[key]].filter(Boolean).map(canonicalJson)
        expect(inputs).toContain(canonicalJson(c))
      }
      for (const [key, result] of Object.entries(m.results)) {
        const days = new Set(
          [...(a.results[key]?.history ?? []), ...(b.results[key]?.history ?? [])].map((h) => h.d),
        )
        for (const attempt of result.history) expect(days.has(attempt.d)).toBe(true)
      }
      for (const day of Object.keys(m.days)) {
        expect(Object.hasOwn(a.days, day) || Object.hasOwn(b.days, day)).toBe(true)
      }
    }
  })
})
