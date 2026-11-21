// «Fremhev tema» (steg 3): familiene i layout/world.yaml, fremhevingen av et tema med samme
// mekanisme som moduluken, regelen for tema og moduluke samtidig, temaet i adressen og
// panelet «Lag».
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { computeFar } from '../src/derive/far'
import { computeLayout } from '../src/derive/layout'
import { weekIndex } from '../src/derive/moduleWeeks'
import {
  combineMarks,
  emphasisMiss,
  familyEmphasis,
  familyMarks,
  pathwayFamilies,
} from '../src/map/family'
import { FAR_UI, FOCUS_UI } from '../src/map/nb'
import { farState } from '../src/map/farView'
import { weekEdgeStates, routeEmphasis, weekMarks } from '../src/map/week'
import { loadGraph } from '../src/model/load'
import { RouteFamily } from '../src/model/schema'
import {
  FAMILY_CHOICES,
  familyQueryFor,
  hasFamilyQuery,
  parseFamilyQuery,
  withFamilyQuery,
  withFocusQuery,
  withWeekQuery,
} from '../src/store/route'

const { graph } = loadGraph()
const map = computeLayout(graph)
const far = computeFar(graph, map)
const world = graph.layout.world!
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

describe('familiene (layout/world.yaml)', () => {
  test('de fire som kan velges, har navn, én bokstav og en form, alle forskjellige', () => {
    // Betydningen bæres aldri av fargen alene: bokstav og form skiller familiene.
    const infos = FAMILY_CHOICES.map((id) => world.families?.[id])
    for (const info of infos) {
      expect(info).toBeDefined()
      expect(info!.letter).toMatch(/^[A-ZÆØÅ]$/)
      expect(info!.shape).not.toBe('none')
    }
    expect(new Set(infos.map((info) => info!.letter)).size).toBe(4)
    expect(new Set(infos.map((info) => info!.shape)).size).toBe(4)
    // Familiene som kan velges, er familiene i skjemaet uten «annet».
    expect([...FAMILY_CHOICES, 'other'].sort()).toEqual([...RouteFamily.options].sort())
  })

  test('hver vei med område har en familie, og et delområde har samme som eieren', () => {
    const families = pathwayFamilies(graph)
    for (const zone of world.zones) expect(families.get(zone.pathway), zone.pathway).toBeDefined()
    expect(families.get('glycolysis')).toBe('carb')
    expect(families.get('beta-oxidation')).toBe('lipid')
    expect(families.get('urea-cycle')).toBe('nitrogen')
    expect(families.get('tca-cycle')).toBe('energy')
  })
})

describe('familietegnet ved navnet i nivået «celle»', () => {
  test('sideveier og planlagte veier har tegn, hovedlinjen og landemerkene ikke', () => {
    for (const route of far.routes) {
      for (const place of [...(route.name?.places ?? []), ...(route.name?.lit ?? [])]) {
        if (!place) continue
        const wanted = route.name!.kind !== 'rank1' && !route.mainline
        expect(place.glyph !== null, `${route.pathway}`).toBe(wanted)
      }
    }
    for (const landmark of far.landmarks) {
      for (const place of landmark.name.places) if (place) expect(place.glyph).toBeNull()
    }
  })

  test('tegnet står på siden av navnet som vender mot linjen (ankeret), innenfor boksen', () => {
    for (const route of far.routes) {
      for (const place of [...(route.name?.places ?? []), ...(route.name?.lit ?? [])]) {
        if (!place?.glyph) continue
        // Navnet vokser bort fra ankeret, og tegnet står mellom ankeret og teksten.
        if (place.anchor === 'start') expect(place.glyph.dx, route.pathway).toBeLessThan(place.dx)
        if (place.anchor === 'end') expect(place.glyph.dx, route.pathway).toBeGreaterThan(place.dx)
        expect(place.anchor, route.pathway).not.toBe('middle')
        expect(place.glyph.dx - 6.5).toBeGreaterThanOrEqual(place.box.x - 1e-9)
        expect(place.glyph.dx + 6.5).toBeLessThanOrEqual(place.box.x + place.box.w + 1e-9)
      }
    }
  })

  test('tegnet kommer fra world.yaml og fargen fra --fam-* (ingen familie i koden)', () => {
    const glyph = read('src/map/FamilyGlyph.svelte')
    expect(glyph).toContain('var(--fam-{family})')
    expect(glyph).toContain('{info.letter}')
    const css = read('src/app.css')
    for (const id of FAMILY_CHOICES) expect(css).toContain(`--fam-${id}:`)
    // Veinavnet sender tegnet videre, og et skjult navn tar tegnet med seg.
    const text = read('src/map/FarNameText.svelte')
    expect(text.indexOf('{#if blank}')).toBeLessThan(text.indexOf('<FamilyGlyph'))
  })
})

describe('fremhevingen av et tema: samme mekanisme som moduluken', () => {
  test('i nivået «celle»: veiene i familien er på, resten tonet ned, ingen flagg', () => {
    const emphasis = familyEmphasis(graph, 'lipid', null)!
    const families = pathwayFamilies(graph)
    for (const [id, state] of emphasis) {
      expect(state.on, id).toBe(families.get(id) === 'lipid')
      expect(state.flagWeek).toBeNull()
    }
    const beta = far.routes.find((r) => r.pathway === 'beta-oxidation')!
    expect(farState(beta.members, emphasis, null, map)).toMatchObject({
      week: true,
      forced: true,
      dimmed: false,
    })
    const glycolysis = far.routes.find((r) => r.pathway === 'glycolysis')!
    expect(farState(glycolysis.members, emphasis, null, map)).toMatchObject({
      week: false,
      dimmed: true,
    })
    // Fettsyresyntesen er tegnet (moduluke 15) og er på som de andre lipidveiene.
    const fattyAcids = far.routes.find((r) => r.pathway === 'fatty-acid-synthesis')!
    expect(fattyAcids.status).toBe('drawn')
    expect(farState(fattyAcids.members, emphasis, null, map).week).toBe(true)
    // En planlagt vei i familien får båndet og navnet i full styrke, som med moduluken. Etter
    // moduluke 15 har lipidfamilien ingen planlagte veier igjen; hemsyntesen i
    // nitrogenfamilien er det samme tilfellet.
    const nitrogen = familyEmphasis(graph, 'nitrogen', null)!
    const heme = far.routes.find((r) => r.pathway === 'heme-synthesis')!
    expect(heme.status).toBe('planned')
    expect(farState(heme.members, nitrogen, null, map).week).toBe(true)
  })

  test('fra nivået «vei»: trinnene og stasjonene utenfor familien tones ned', () => {
    const marks = familyMarks(graph, map, 'lipid')
    const states = weekEdgeStates(map, marks)
    expect(marks.pathways.has('beta-oxidation')).toBe(true)
    expect(marks.pathways.has('glycolysis')).toBe(false)
    const betaEdge = map.edges.find((edge) => edge.pathway === 'beta-oxidation')!
    const glycolysisEdge = map.edges.find((edge) => edge.pathway === 'glycolysis')!
    expect(states.get(betaEdge.reaction)?.dimmed ?? false).toBe(false)
    expect(states.get(glycolysisEdge.reaction)?.dimmed).toBe(true)
    for (const key of betaEdge.nodes) expect(marks.nodes.has(key)).toBe(true)
  })

  test('karbohydrater: glukoneogenesen låner glykolysens trinn i sin egen retning', () => {
    const marks = familyMarks(graph, map, 'carb')
    // Alle trinnene i glykolysen er med, og ingen er lånt: begge er karbohydrater.
    for (const edge of map.edges.filter((e) => e.pathway === 'glycolysis')) {
      expect(marks.reactions.has(edge.reaction)).toBe(true)
      expect(marks.borrowed.has(edge.reaction)).toBe(false)
    }
  })

  test('uten tema er fremhevingen ukens, og uten noen av dem ingen', () => {
    expect(familyEmphasis(graph, null, null)).toBeNull()
    const week = routeEmphasis(weekIndex(graph), { week: 14, mode: 'only' })
    expect(familyEmphasis(graph, null, week)).toEqual(week)
    const w = weekMarks(graph, map, { week: 14, mode: 'only' })
    expect(combineMarks(map, w, null)).toBe(w)
    expect(combineMarks(map, null, null)).toBeNull()
  })
})

describe('tema og moduluke samtidig: båndet viser temaet, moduluken demper videre', () => {
  const week = { week: 14, mode: 'only' } as const
  const byWeek = routeEmphasis(weekIndex(graph), week)
  const both = familyEmphasis(graph, 'carb', byWeek)!
  const families = pathwayFamilies(graph)

  test('fremhevet er det som hører til både temaet og uken', () => {
    for (const [id, state] of both) {
      const expected = families.get(id) === 'carb' && byWeek.get(id)?.on === true
      expect(state.on, id).toBe(expected)
    }
    // Glukoneogenesen (karbohydrat, uke 14) er med, glykolysen (uke 13) og β-oksidasjonen
    // (lipid) er ikke.
    expect(both.get('gluconeogenesis')?.on).toBe(true)
    expect(both.get('glycolysis')?.on).toBe(false)
    expect(both.get('beta-oxidation')?.on).toBe(false)
  })

  test('med «til og med» står ukeflagget som før', () => {
    const upto = routeEmphasis(weekIndex(graph), { week: 14, mode: 'upto' })
    const combined = familyEmphasis(graph, 'carb', upto)!
    expect(combined.get('glycolysis')).toEqual({ on: true, flagWeek: 13 })
    expect(combined.get('gluconeogenesis')).toEqual({ on: true, flagWeek: null })
    expect(combined.get('beta-oxidation')).toEqual({ on: false, flagWeek: null })
  })

  test('i nivået «vei»: bare trinnene i begge står med full styrke', () => {
    const w = weekMarks(graph, map, week)!
    const f = familyMarks(graph, map, 'carb')
    const marks = combineMarks(map, w, f)!
    for (const id of marks.reactions) {
      expect(w.reactions.has(id) && f.reactions.has(id)).toBe(true)
    }
    for (const id of w.reactions) {
      if (f.reactions.has(id)) expect(marks.reactions.has(id)).toBe(true)
    }
    expect(marks.pathways.has('gluconeogenesis')).toBe(true)
    expect(marks.pathways.has('beta-oxidation')).toBe(false)
    // Stasjonene følger trinnene.
    for (const edge of map.edges) {
      if (!marks.reactions.has(edge.reaction)) continue
      for (const key of edge.nodes) expect(marks.nodes.has(key)).toBe(true)
    }
  })
})

describe('temaet i adressen (?tema=…)', () => {
  test('leses og skrives som fokus, bare med familiene som kan velges', () => {
    expect(parseFamilyQuery('#/kart?tema=lipid')).toBe('lipid')
    expect(parseFamilyQuery('#/kart?moduluke=14&tema=carb')).toBe('carb')
    expect(parseFamilyQuery('#/kart?tema=other')).toBeNull()
    expect(parseFamilyQuery('#/kart?tema=lipider')).toBeNull()
    expect(parseFamilyQuery('#/kart')).toBeNull()
    expect(hasFamilyQuery('#/kart?tema=x')).toBe(true)
    expect(withFamilyQuery('#/kart', 'lipid')).toBe('#/kart?tema=lipid')
    expect(withFamilyQuery('#/kart?tema=lipid', null)).toBe('#/kart')
    expect(withFamilyQuery('', 'energy')).toBe('#/kart?tema=energy')
  })

  test('står sammen med moduluke og fokus, og hver kan byttes uten å røre de andre', () => {
    let hash = withWeekQuery('#/kart', { week: 14, mode: 'upto' })
    hash = withFocusQuery(hash, { pathway: 'oxphos', area: false })
    hash = withFamilyQuery(hash, 'lipid')
    expect(hash).toBe('#/kart?moduluke=14&modus=tom&fokus=oxphos&tema=lipid')
    expect(parseFamilyQuery(hash)).toBe('lipid')
    expect(withWeekQuery(hash, null)).toBe('#/kart?fokus=oxphos&tema=lipid')
    expect(withFocusQuery(hash, null)).toBe('#/kart?moduluke=14&modus=tom&tema=lipid')
    expect(withFamilyQuery(hash, null)).toBe('#/kart?moduluke=14&modus=tom&fokus=oxphos')
  })

  test('bare kartet har tema: banearket får det skrevet bort', () => {
    expect(familyQueryFor('#/kart', { view: 'map', reaction: null }, 'carb')).toBe(
      '#/kart?tema=carb',
    )
    expect(
      familyQueryFor('#/ark/glycolysis?tema=carb', { view: 'sheet', pathway: 'glycolysis' }, null),
    ).toBe('#/ark/glycolysis')
  })
})

describe('panelet «Lag», statuslinjen og tegnforklaringen', () => {
  test('fire familieknapper, én om gangen, og en setning om at grupperingen er redaksjonell', () => {
    const panel = read('src/map/rail/LayerPanel.svelte')
    expect(panel).toContain('aria-pressed={app.family === id}')
    // Et nytt klikk på den som er valgt, slår temaet av.
    expect(panel).toContain('app.setFamily(app.family === id ? null : id)')
    expect(panel).toContain('RAIL_UI.familyNote')
    expect(panel).toContain("app.layerOn('planned')")
    const text = read('src/map/rail/text.ts')
    expect(text).toMatch(
      /familyNote:\s*\n?\s*'Inndelingen i tema er laget for oversiktens skyld\. Den er ikke fra forelesningene\.'/,
    )
  })

  test('statuslinjen har merket «Tema: lipider ×»', async () => {
    const { RAIL_UI } = await import('../src/map/rail/text')
    expect(RAIL_UI.familyChip(world.families!.lipid!.name)).toBe('Tema: lipider')
    const view = read('src/views/MapView.svelte')
    expect(view).toContain("id: 'family'")
    expect(view).toContain('onremove: () => app.setFamily(null)')
  })

  test('tegnforklaringen har en rad for temabåndet og ett tegn per familie fra world.yaml', () => {
    const legend = read('src/map/Legend.svelte')
    expect(legend).toContain('far-band family')
    expect(legend).toContain('{#each familyRows as { id, info } (id)}')
    expect(legend).toContain('<FamilyGlyph family={id} {info} />')
  })

  test('bryteren «Planlagte veier» skjuler antydningene og navnene deres i nivået «celle»', () => {
    const canvas = read('src/map/MapCanvas.svelte')
    expect(canvas).toContain("class:mk-no-planned={!app.layerOn('planned')}")
    const css = read('src/map/far.css')
    expect(css).toMatch(
      /\.mk-svg\.mk-no-planned :is\(\.mk-hint, \.mk-far-planned\):not\(\.mk-week-on, \.mk-forced, \.mk-selected\) \{\s*display: none;/,
    )
  })

  test('en fremhevet planlagt vei står selv med «Planlagte veier» av', () => {
    // Antydningen og navnet får de samme klassene som unntas over.
    for (const file of ['src/map/RouteHint.svelte', 'src/map/RouteName.svelte']) {
      const text = read(file)
      expect(text).toContain('class:mk-week-on={state.week}')
      expect(text).toContain('class:mk-forced={state.forced}')
      expect(text).toContain('class:mk-selected={selected}')
    }
  })
})

describe('fokus, tema og moduluke samtidig', () => {
  const families = pathwayFamilies(graph)
  const week13 = routeEmphasis(weekIndex(graph), { week: 13, mode: 'only' })

  test('fokus i temaet: ingenting å si fra om', () => {
    expect(emphasisMiss(families, ['oxphos'], 'energy', null)).toBeNull()
    expect(emphasisMiss(families, ['glycolysis'], 'carb', week13)).toBeNull()
    expect(emphasisMiss(families, ['glycolysis'], null, null)).toBeNull()
  })

  test('fokus utenfor temaet: statuslinjen sier hvorfor alt er tonet ned', () => {
    const miss = emphasisMiss(families, ['glycolysis'], 'lipid', null)
    expect(miss).toEqual({ week: false, family: true })
    expect(FOCUS_UI.outside(FAR_UI.outsideOf(miss!.week, miss!.family))).toContain('utenfor temaet')
    // Den fokuserte veien står da tonet ned i nivået «celle», som alt annet (samme regel).
    const glycolysis = far.routes.find((r) => r.pathway === 'glycolysis')!
    const emphasis = familyEmphasis(graph, 'lipid', null)
    expect(farState(glycolysis.members, emphasis, null, map).dimmed).toBe(true)
  })

  test('«utenfor …» nevner bare det veien faktisk faller utenfor', () => {
    // I temaet, men ikke fra uken: utenfor ukevalget, ikke «temaet og ukevalget».
    expect(week13.get('beta-oxidation')?.on).toBe(false)
    expect(emphasisMiss(families, ['beta-oxidation'], 'lipid', week13)).toEqual({
      week: true,
      family: false,
    })
    // Fra uken, men ikke i temaet: utenfor temaet.
    expect(week13.get('glycolysis')?.on).toBe(true)
    expect(emphasisMiss(families, ['glycolysis'], 'lipid', week13)).toEqual({
      week: false,
      family: true,
    })
    expect(FAR_UI.outsideOf(true, false)).toBe('ukevalget')
    expect(FAR_UI.outsideOf(false, true)).toBe('temaet')
  })

  test('veinavnene til skjermlesere nevner temaet', () => {
    expect(FAR_UI.routeLabel('β-oksidasjon', null, null, 'Lipider')).toBe(
      'β-oksidasjon (tema lipider): fly til veien og slå på fokus.',
    )
    expect(FAR_UI.plannedLabel('lipidsyntese', 'skrevet', 14, null, 'Lipider')).toBe(
      'lipidsyntese (skrevet, tema lipider, moduluke 14). Vis detaljer.',
    )
    expect(FAR_UI.routeLabel('glykolysen', null, 'temaet')).toBe(
      'glykolysen (utenfor temaet): fly til veien og slå på fokus.',
    )
    const canvas = read('src/map/MapCanvas.svelte')
    expect(canvas).toContain('emphasisMiss(routeFamilies, route.members, app.family, weekOnly)')
  })

  test('alle planlagte veier i et tema er fremhevet, så «Planlagte veier» av ikke skjuler dem', () => {
    for (const family of FAMILY_CHOICES) {
      const emphasis = familyEmphasis(graph, family, null)
      for (const route of far.routes) {
        if (route.status !== 'planned' || families.get(route.pathway) !== family) continue
        expect(farState(route.members, emphasis, null, map).week, route.pathway).toBe(true)
      }
    }
  })
})

describe('tilstanden i appen', () => {
  test('temaet og laget «Planlagte veier» kan slås av og på', async () => {
    const { app } = await import('../src/store/app.svelte')
    expect(app.family).toBeNull()
    app.setFamily('lipid')
    expect(app.family).toBe('lipid')
    app.setFamily(null)
    expect(app.family).toBeNull()
    expect(app.layerOn('planned')).toBe(true)
    app.setLayer('planned', false)
    expect(app.layerOn('planned')).toBe(false)
    app.setLayer('planned', true)
    expect(app.layerOn('planned')).toBe(true)
  })

  test('«Navn i cellen» kan slås av, og et lag som er av, gir et merke ved «Lag»', async () => {
    const { app, MAP_LAYERS } = await import('../src/store/app.svelte')
    expect([...MAP_LAYERS]).toEqual(['planned', 'cellnames'])
    app.setLayer('cellnames', false)
    expect(app.layerOn('cellnames')).toBe(false)
    expect(app.layersOff).toEqual(['cellnames'])
    app.setLayer('cellnames', true)
    expect(app.layersOff).toEqual([])
    const view = read('src/views/MapView.svelte')
    expect(view).toContain('if (app.layersOff.length > 0) {')
    expect(read('src/map/MapCanvas.svelte')).toContain(
      "class:mk-no-cellnames={!app.layerOn('cellnames')}",
    )
  })
})
