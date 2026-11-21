// Etappe Ø8: kartet farget etter mestring (SPEC.md §5.7). Klassen og merket per tema regnes
// fra de samme radene som Øv-siden (overview.ts → stairStatus), merket står på ukeflaggets
// plass, svake trinn er snittet av oppgavene om reaksjonen, og bryteren av lar kartet være
// som før. Oppgavene kommer fra innholdet; testene sjekker reglene, ikke fagstoffet.
import { readFileSync } from 'node:fs'
import { render } from 'svelte/server'
import { describe, expect, test } from 'vitest'
import { FAR_TYPE, farLayout } from '../src/derive/far'
import { computeLayout, textWidth } from '../src/derive/layout'
import FarNameText from '../src/map/FarNameText.svelte'
import Legend from '../src/map/Legend.svelte'
import { farPlaces, PLAIN_STATE } from '../src/map/farView'
import RouteName from '../src/map/RouteName.svelte'
import RouteTrunk from '../src/map/RouteTrunk.svelte'
import { masteryChip } from '../src/map/rail/chips'
import { loadGraph } from '../src/model/load'
import { loadCatalog } from '../src/quiz/catalog'
import {
  areaMasteries,
  BADGE_CLOCK,
  BADGE_CLOCK_SCALE,
  badgeLineText,
  badgeText,
  type MasteryBadge,
  MASTERY_BADGES_WIDEST,
  masteryBadge,
  masteryOfStatuses,
  mapMastery,
  routeMasteries,
  weakReactions,
} from '../src/quiz/mapMastery'
import { overviewWeeks } from '../src/quiz/overview'
import { emptyProgress, type Progress, withSettings } from '../src/quiz/progress'
import { parseProgress, serializeProgress } from '../src/quiz/progress'
import { MASTERY_UI } from '../src/quiz/practiceText'
import { buildStairs, type StepNo, type StepState, type StepStatus } from '../src/quiz/stair'

const graph = loadGraph().graph
const catalog = loadCatalog()
const stairs = buildStairs(graph, catalog, null)
const NOW = new Date(2026, 10, 21, 12)
const read = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

function statuses(...states: StepState[]): StepStatus[] {
  return states.map(
    (state, i) =>
      ({
        step: (i + 1) as StepNo,
        state,
        unavailable: state === 'na' ? 'too-few' : null,
      }) as StepStatus,
  )
}

const of = (...states: StepState[]) =>
  masteryOfStatuses(
    'area-x',
    statuses(...states),
    states.some((s) => s !== 'none' && s !== 'na'),
  )

describe('klassen og merket per tema (SPEC 5.7)', () => {
  test('ikke begynt: klasse 0 uten merke; begynt uten bestått: «0/4»', () => {
    const none = of('none', 'none', 'none', 'none')
    expect(none).toMatchObject({ cls: 0, started: false, of: 4, reached: 0 })
    expect(masteryBadge(none)).toBeNull()
    const begun = of('ongoing', 'none', 'none', 'none')
    expect(begun.cls).toBe(0)
    expect(masteryBadge(begun)).toEqual({ cls: 0, count: '0/4', check: false, clock: false })
    // «Klar for neste» er ikke bestått.
    expect(of('ready', 'ready', 'none', 'none').cls).toBe(0)
  })

  test('høyeste beståtte trinn gir klassen; alt bestått gir «4/4 ✓»', () => {
    expect(of('passed', 'passed', 'ongoing', 'none').cls).toBe(2)
    expect(masteryBadge(of('passed', 'passed', 'ongoing', 'none'))?.count).toBe('2/4')
    // Ingen lås: trinn 3 bestått uten trinn 2 gir klasse 3, men merket teller det som er
    // bestått («2/4»), så et hull i trappen aldri ser ut som «alt bestått».
    expect(of('passed', 'ongoing', 'passed', 'none').cls).toBe(3)
    expect(masteryBadge(of('passed', 'ongoing', 'passed', 'none'))?.count).toBe('2/4')
    const gap = of('passed', 'none', 'passed', 'passed')
    expect(gap.cls).toBe(4)
    expect(masteryBadge(gap)).toEqual({ cls: 4, count: '3/4', check: false, clock: false })
    const all = of('passed', 'passed', 'passed', 'passed')
    expect(all).toMatchObject({ cls: 4, done: true, rep: false })
    expect(badgeText(masteryBadge(all)!)).toBe(' 4/4 ✓')
  })

  test('et trinn som trenger repetisjon teller ikke, og gir klokke', () => {
    const top = of('passed', 'passed', 'rep', 'none')
    expect(top).toMatchObject({ cls: 2, rep: true, done: false })
    expect(badgeText(masteryBadge(top)!)).toBe(' 2/4 ◷')
    expect(of('passed', 'rep', 'none', 'none').cls).toBe(1)
    // Klokken står ikke for et tema der ingenting trenger repetisjon.
    expect(masteryBadge(of('passed', 'ongoing', 'none', 'none'))?.clock).toBe(false)
  })

  test('klassen er høyeste trinn som er bestått og ikke trenger repetisjon (SPEC 5.7)', () => {
    // Trinn 1 og 2 til repetisjon, 3 og 4 bestått: klasse 4, men ikke «alt bestått» (ikke tykk).
    const fat = of('rep', 'rep', 'passed', 'passed')
    expect(fat).toMatchObject({ cls: 4, rep: true, done: false, reached: 2 })
    expect(badgeText(masteryBadge(fat)!)).toBe(' 2/4 ◷')
    // Trinnet som trenger repetisjon, senker klassen når det var det høyeste.
    expect(of('passed', 'passed', 'passed', 'rep').cls).toBe(3)
    expect(of('passed', 'rep', 'none', 'none').cls).toBe(1)
    expect(of('rep', 'none', 'none', 'none')).toMatchObject({ cls: 0, rep: true })
    expect(of('passed', 'na', 'rep', 'passed').cls).toBe(4)
    // Uten repetisjon: som før.
    expect(of('passed', 'passed', 'passed', 'passed').cls).toBe(4)
  })

  test('et trinn med strek teller ikke: «3/3 ✓», aldri «4/4 ✓»', () => {
    const drawnless = of('passed', 'na', 'passed', 'passed')
    expect(masteryBadge(drawnless)).toEqual({ cls: 4, count: '3/3', check: true, clock: false })
    expect(of('passed', 'na', 'passed', 'none').reached).toBe(2)
    const fewQuestions = of('passed', 'passed', 'passed', 'na')
    expect(fewQuestions.cls).toBe(3)
    expect(badgeText(masteryBadge(fewQuestions)!)).toBe(' 3/3 ✓')
  })

  test('hake og klokke står aldri sammen, så det bredeste merket er kjent', () => {
    const states: StepState[] = ['none', 'ongoing', 'ready', 'passed', 'rep', 'na']
    for (const a of states)
      for (const b of states)
        for (const c of states)
          for (const d of states) {
            const badge = masteryBadge(of(a, b, c, d))
            if (badge) expect(badge.check && badge.clock).toBe(false)
          }
  })

  test('klassen regnes fra de samme radene som Øv-siden', () => {
    const progress: Progress = {
      ...emptyProgress(),
      stairs: {
        'area-glycolysis': { passed: { '1': '2026-11-02', '2': '2026-11-05' } },
      },
    }
    const masteries = areaMasteries(stairs, progress, NOW)
    const rows = overviewWeeks(stairs, progress, NOW).flatMap((week) => week.rows)
    expect([...masteries.keys()]).toEqual(rows.map((row) => row.areaId))
    for (const row of rows) {
      const mastery = masteries.get(row.areaId)!
      expect(mastery).toEqual(masteryOfStatuses(row.areaId, row.statuses, row.started))
    }
    expect(masteries.get('area-glycolysis')).toMatchObject({ cls: 2, started: true })
    // Uten fremdrift: ingen tema er begynt, og ingen får merke.
    for (const mastery of areaMasteries(stairs, emptyProgress(), NOW).values()) {
      expect(mastery.cls).toBe(0)
      expect(masteryBadge(mastery)).toBeNull()
    }
  })
})

describe('veiene på kartet', () => {
  const masteries = new Map([
    ['a', masteryOfStatuses('a', statuses('passed', 'none', 'none', 'none'), true)],
    ['b', masteryOfStatuses('b', statuses('none', 'none', 'none', 'none'), false)],
  ])

  test('alle veiene i temaet får klassen, bare den første med navn får merket', () => {
    const routes = [
      { pathway: 'p2', members: ['p2'], named: true },
      { pathway: 'p1', members: ['p1', 'p1-sub'], named: true },
      { pathway: 'q1', members: ['q1'], named: true },
      { pathway: 'loose', members: ['loose'], named: true },
    ]
    const areas = [
      { id: 'a', walkOrder: ['p1-sub', 'p2'] },
      { id: 'b', walkOrder: ['q1'] },
    ]
    const out = routeMasteries(routes, areas, masteries)
    // p1-sub står i ruten p1: den bærer merket, p2 får bare fargen.
    expect(out.get('p1')).toMatchObject({ cls: 1, areaId: 'a' })
    expect(out.get('p1')?.badge?.count).toBe('1/4')
    expect(out.get('p2')).toMatchObject({ cls: 1, badge: null })
    // Ikke begynt: grå (klasse 0), uten merke.
    expect(out.get('q1')).toMatchObject({ cls: 0, badge: null })
    // Uten tema: vanlig farge, dempet.
    expect(out.get('loose')).toMatchObject({ cls: null, badge: null, areaId: null })
  })

  test('hovedveien uten navn på kartet: merket går til neste vei i rekkefølgen', () => {
    const routes = [
      { pathway: 'p1', members: ['p1'], named: false },
      { pathway: 'p2', members: ['p2'], named: true },
    ]
    const out = routeMasteries(routes, [{ id: 'a', walkOrder: ['p1', 'p2'] }], masteries)
    expect(out.get('p1')?.badge).toBeNull()
    expect(out.get('p2')?.badge?.count).toBe('1/4')
  })

  test('med det ekte kartet får hvert begynt tema ett merke', () => {
    const progress: Progress = {
      ...emptyProgress(),
      stairs: Object.fromEntries(
        stairs.areas.map((stair) => [stair.area.id, { passed: { '1': '2026-11-02' } }]),
      ),
    }
    const map = computeLayout(graph)
    const far = farLayout(graph, map)
    const view = mapMastery(stairs, progress, NOW)
    const out = routeMasteries(
      far.routes.map((route) => ({
        pathway: route.pathway,
        members: route.members,
        named: route.name !== null,
      })),
      view.areas,
      view.masteries,
    )
    const badges = [...out.values()].filter((entry) => entry.badge !== null)
    const withRoute = stairs.areas.filter((stair) =>
      stair.area.pathways.some((id) => far.routes.some((route) => route.members.includes(id))),
    )
    expect(new Set(badges.map((entry) => entry.areaId)).size).toBe(badges.length)
    expect(badges.length).toBe(withRoute.length)
    // Glykolysen bærer merket på glykolysen (første vei i temaet).
    expect(out.get('glycolysis')?.badge).not.toBeNull()
  })
})

describe('merket får plass der ukeflagget får plass (far.ts, flagBox)', () => {
  // Plassene er kontrollert med det bredeste ukeflagget. Merket er aldri bredere i noen form.
  // Klokken tegnes i BADGE_CLOCK_SCALE ganger skriftstørrelsen (far.css, .mk-far-clock), så
  // den regnes for seg i den størrelsen.
  const width = (text: string, badge: MasteryBadge, font: number) => {
    if (!badge.clock || !text.endsWith(BADGE_CLOCK)) return textWidth(text, font)
    const rest = text.slice(0, -` ${BADGE_CLOCK}`.length)
    return textWidth(rest, font) + textWidth(` ${BADGE_CLOCK}`, font * BADGE_CLOCK_SCALE)
  }
  test.each(MASTERY_BADGES_WIDEST.map((badge) => [badge.count, badge] as const))(
    '%s',
    (_, badge: MasteryBadge) => {
      for (const font of [10.5, 11.5, 13]) {
        expect(width(badgeText(badge), badge, font)).toBeLessThanOrEqual(
          textWidth(FAR_TYPE.flag, font),
        )
        expect(width(badgeText(badge, true), badge, font)).toBeLessThanOrEqual(
          textWidth(FAR_TYPE.flagShort, font),
        )
        expect(width(badgeLineText(badge), badge, font)).toBeLessThanOrEqual(
          textWidth(FAR_TYPE.flagLine, font),
        )
      }
    },
  )

  test('klokkens størrelse i CSS er den testen regner med', () => {
    const css = read('src/map/far.css')
    expect(css).toMatch(new RegExp(`\\.mk-far-clock \\{[^}]*font-size: ${BADGE_CLOCK_SCALE}em;`))
  })
})

describe('svake trinn (nivået «vei» og innover)', () => {
  const withReaction = [...stairs.tasks.values()].filter((task) => task.reactionId)

  test('snittet av oppgavene du har prøvd; usette oppgaver er ikke svake', () => {
    const task = withReaction[0]
    const reaction = task.reactionId!
    expect(weakReactions(stairs, emptyProgress(), NOW).size).toBe(0)
    const low: Progress = {
      ...emptyProgress(),
      results: { [task.key]: { n: 1, history: [{ d: '2026-11-20', s: 0 }] } },
    }
    expect(weakReactions(stairs, low, NOW).has(reaction)).toBe(true)
    const high: Progress = {
      ...emptyProgress(),
      results: { [task.key]: { n: 1, history: [{ d: '2026-11-20', s: 1 }] } },
    }
    expect(weakReactions(stairs, high, NOW).has(reaction)).toBe(false)
    // To oppgaver om samme reaksjon: snittet avgjør.
    const other = withReaction.find((t) => t.reactionId === reaction && t.key !== task.key)
    if (other) {
      const mixed: Progress = {
        ...emptyProgress(),
        results: {
          [task.key]: { n: 1, history: [{ d: '2026-11-20', s: 1 }] },
          [other.key]: { n: 1, history: [{ d: '2026-11-20', s: 0.5 }] },
        },
      }
      expect(weakReactions(stairs, mixed, NOW).has(reaction)).toBe(false)
    }
  })
})

describe('bryteren', () => {
  test('lagres i settings.masteryOnMap, standard av, og gammel fremdrift leses uendret', () => {
    expect(emptyProgress().settings.masteryOnMap).toBe(false)
    const on = withSettings(emptyProgress(), { masteryOnMap: true })
    const again = parseProgress(serializeProgress(on))
    expect(again.progress.settings.masteryOnMap).toBe(true)
    const old = parseProgress(serializeProgress(emptyProgress()))
    expect(old.progress).toEqual(emptyProgress())
  })

  test('«Mestring ×» slår fargen av', () => {
    let off = false
    const chip = masteryChip(() => (off = true))
    expect(chip.label).toBe('Mestring')
    chip.onremove()
    expect(off).toBe(true)
  })

  test('av: veiene og navnene tegnes nøyaktig som før', () => {
    const map = computeLayout(graph)
    const far = farLayout(graph, map)
    const halo = () => 'var(--paper-solid)'
    for (const route of far.routes) {
      if (route.status === 'drawn' && route.d !== '') {
        const plain = render(RouteTrunk, { props: { route, state: PLAIN_STATE } }).body
        const off = render(RouteTrunk, {
          props: { route, state: PLAIN_STATE, mastery: undefined },
        }).body
        expect(off).toBe(plain)
        expect(off).not.toMatch(/mk-m-/)
        const on = render(RouteTrunk, { props: { route, state: PLAIN_STATE, mastery: 2 } }).body
        expect(on).toContain('mk-m-2')
      }
      if (route.name) {
        const places = farPlaces(route.name, halo)
        const base = { route, places, state: PLAIN_STATE, label: route.pathway }
        const plain = render(RouteName, { props: base }).body
        const off = render(RouteName, { props: { ...base, badge: null } }).body
        expect(off).toBe(plain)
        expect(off).not.toContain('mk-far-badge')
      }
    }
  })

  test('på: merket står på ukeflaggets plass, og står i stedet for flagget', () => {
    const map = computeLayout(graph)
    const far = farLayout(graph, map)
    const route = far.routes.find(
      (r) => r.name && r.name.places.some((p) => p?.flag.on === 'name'),
    )!
    const view = farPlaces(route.name!, () => 'white').find((v) => v.place.flag.on === 'name')!
    const badge = { cls: 2, count: '2/4', check: false, clock: true } as const
    const body = render(FarNameText, { props: { view, flag: 13, badge } }).body
    expect(body).toContain('mk-far-badge')
    expect(body.replace(/<!--[^>]*-->/g, '')).toContain(
      ' 2/4<tspan class="mk-far-clock"> ◷</tspan>',
    )
    expect(body).not.toContain('uke 13')
    const week = render(FarNameText, { props: { view, flag: 13 } }).body
    expect(week).toContain('uke 13')
  })

  test('kartet: klassene finnes bare mens fargen er på, og ingen ny beregning per bilde', () => {
    const canvas = read('src/map/MapCanvas.svelte')
    expect(canvas).toContain('class:mk-mastery-on={mastery !== null}')
    // Klassen og merket per vei regnes når `mastery` endres, ikke av zoomen.
    expect(canvas).toMatch(/const routeMastery = \$derived\(\s*mastery\s*\?\s*routeMasteries\(/)
    const view = read('src/views/MapView.svelte')
    // Under en øktmaske er fargen av (den kunne røpe hvor du står i temaet du øver på).
    expect(view).toContain('quizProgress.settings.masteryOnMap && app.mask === null')
    expect(view).toMatch(
      /masteryOn \? mapMastery\(stairs, quizProgress\.saved, new Date\(\)\) : null/,
    )
    // Bryteren står på Øv-siden og i Lag-panelet.
    expect(read('src/views/QuizView.svelte')).toContain('masteryOnMap: event.currentTarget.checked')
    expect(read('src/map/rail/LayerPanel.svelte')).toContain('label={MASTERY_UI.toggle}')
  })

  test('svake trinn er ett eget lag uten treff', () => {
    const canvas = read('src/map/MapCanvas.svelte')
    expect(canvas).toMatch(/<g class="lod-mid mk-weak-layer" aria-hidden="true">/)
    expect(read('src/map/map.css')).toMatch(/\.mk-weak-at \{[^}]*pointer-events: none;/)
  })

  test('tokens: ettfarget skala med light-dark(), og familiefargene slås av', () => {
    const css = read('src/app.css')
    for (const cls of [0, 1, 2, 3, 4]) {
      expect(css).toMatch(
        new RegExp(`--mastery-${cls}: light-dark\\(#[0-9a-f]{6}, #[0-9a-f]{6}\\);`),
      )
    }
    const far = read('src/map/far.css')
    expect(far).toMatch(/\.mk-svg\.mk-mastery-on \{[^}]*--fam-carb: var\(--ink-soft\);/)
  })
})

describe('kontrast for laveste klasse (SPEC 5.7)', () => {
  const lum = (hex: string) => {
    const c = [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  }
  const ratio = (a: string, b: string) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
    return (x + 0.05) / (y + 0.05)
  }
  const token = (css: string, name: string): [string, string] => {
    const m = css.match(new RegExp(`--${name}: light-dark\\((#[0-9a-f]{6}), (#[0-9a-f]{6})\\)`))
    expect(m, name).not.toBeNull()
    return [m![1], m![2]]
  }

  test('klasse 0 og 1 har minst 3:1 som strek mot rommene og blodbåndet, i begge temaer', () => {
    const css = read('src/app.css')
    const rooms = [
      'compartment-cytosol',
      'compartment-matrix',
      'compartment-ims',
      'map-bg',
      'blood',
    ]
    for (const cls of ['mastery-0', 'mastery-1']) {
      const [light, dark] = token(css, cls)
      for (const room of rooms) {
        const [bgLight, bgDark] = token(css, room)
        expect(ratio(light, bgLight), `${cls} lys mot ${room}`).toBeGreaterThanOrEqual(3)
        expect(ratio(dark, bgDark), `${cls} mørk mot ${room}`).toBeGreaterThanOrEqual(3)
      }
    }
  })
})

describe('kontrollen av Ø8', () => {
  test('tykkelsen betyr «alt bestått»: bare med done, ikke for klasse 4 med hull', () => {
    const masteries = new Map([
      ['gap', masteryOfStatuses('gap', statuses('passed', 'none', 'passed', 'passed'), true)],
      ['all', masteryOfStatuses('all', statuses('passed', 'passed', 'passed', 'passed'), true)],
    ])
    const out = routeMasteries(
      [
        { pathway: 'g', members: ['g'], named: true },
        { pathway: 'a', members: ['a'], named: true },
        { pathway: 'loose', members: ['loose'], named: true },
      ],
      [
        { id: 'gap', walkOrder: ['g'] },
        { id: 'all', walkOrder: ['a'] },
      ],
      masteries,
    )
    expect(out.get('g')).toMatchObject({ cls: 4, done: false })
    expect(out.get('a')).toMatchObject({ cls: 4, done: true })
    expect(out.get('loose')).toMatchObject({ cls: null, done: false })
    const far = farLayout(graph, computeLayout(graph))
    const route = far.routes.find((r) => r.status === 'drawn' && r.d !== '')!
    const thin = render(RouteTrunk, { props: { route, state: PLAIN_STATE, mastery: 4 } }).body
    expect(thin).toContain('mk-m-4')
    expect(thin).not.toContain('mk-m-done')
    const thick = render(RouteTrunk, {
      props: { route, state: PLAIN_STATE, mastery: 4, masteryDone: true },
    }).body
    expect(thick).toContain('mk-m-done')
    // Av: ingen klasse, heller ikke med masteryDone.
    const off = render(RouteTrunk, { props: { route, state: PLAIN_STATE, masteryDone: true } })
    expect(off.body).not.toMatch(/mk-m-/)
    const css = read('src/map/far.css')
    expect(css).not.toMatch(/\.mk-m-4 \.mk-route-(line|casing) \{[^}]*stroke-width/)
    expect(css).toMatch(/\.mk-route\.mk-m-done \.mk-route-line \{[^}]*stroke-width/)
  })

  test('klasse 0 har et annet strekmønster enn returløpet', () => {
    const css = read('src/map/far.css')
    const dash = (selector: string) =>
      css.match(new RegExp(`${selector} \\{[^}]*stroke-dasharray: ([^;]+);`))?.[1]
    const zero = dash('\\.mk-route\\.mk-m-0 \\.mk-route-line')
    const back = dash('\\.mk-style-return \\.mk-route-line')
    expect(zero).toBeDefined()
    expect(back).toBeDefined()
    expect(zero).not.toBe(back)
  })

  test('etiketten får aldri to punktum etter hverandre', () => {
    expect(MASTERY_UI.withNote('glykolysen: fly til veien og slå på fokus.', 'Mestring: 1')).toBe(
      'glykolysen: fly til veien og slå på fokus. Mestring: 1',
    )
    expect(MASTERY_UI.withNote('Trinn 3', 'Mestring: 1')).toBe('Trinn 3. Mestring: 1')
    const canvas = read('src/map/MapCanvas.svelte')
    expect(canvas).toContain('MASTERY_UI.withNote(label, MASTERY_UI.badgeLabel(badge))')
    expect(canvas).not.toContain('`${label}. ${MASTERY_UI.badgeLabel(badge)}`')
  })

  test('svake trinn står også i etiketten til trinnummeret', () => {
    const canvas = read('src/map/MapCanvas.svelte')
    expect(canvas).toContain('weak={mastery?.weak.has(view.reaction.id) ?? false}')
    const edge = read('src/map/MapEdge.svelte')
    expect(edge).toContain('MASTERY_UI.withNote(plainBadgeLabel, MASTERY_UI.weakStep)')
  })

  test('tallet i merket har klassens farge, klokken en varm farge', () => {
    const map = computeLayout(graph)
    const far = farLayout(graph, map)
    const route = far.routes.find(
      (r) => r.name && r.name.places.some((p) => p?.flag.on === 'name'),
    )!
    const view = farPlaces(route.name!, () => 'white').find((v) => v.place.flag.on === 'name')!
    const badge = { cls: 0, count: '0/4', check: false, clock: true } as const
    const body = render(FarNameText, { props: { view, badge } }).body
    expect(body).toContain('mk-far-badge-c0')
    const css = read('src/map/far.css')
    expect(css).toMatch(/\.mk-far-badge\.mk-far-badge-c0 \{\s*fill: var\(--mastery-0\);/)
    expect(css).toMatch(/\.mk-far-clock \{[^}]*fill: var\(--mastery-due\);/)
    expect(read('src/app.css')).toMatch(/--mastery-due: light-dark\(#[0-9a-f]{6}, #[0-9a-f]{6}\);/)
  })

  test('tegnforklaringen forklarer mestringsfargen når den er på', () => {
    const off = render(Legend, { props: { open: true, embedded: true } }).body
    expect(off).not.toContain('Farget etter mestring')
    const on = render(Legend, { props: { open: true, embedded: true, mastery: true } }).body
    for (const text of [
      'Farget etter mestring',
      '2/4',
      '4/4 ✓',
      '◷',
      'stiplet ring',
      'lange streker',
    ])
      expect(on).toContain(text)
    expect(read('src/views/MapView.svelte')).toContain('mastery={masteryOn}')
  })
})
