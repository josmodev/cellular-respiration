// Kartmaskene under en øvingsøkt (etappe Ø2, SPEC.md §2.0): oppskriftene for hver rad i
// tabellen, logikken med temaet foran naboveiene, unntak og tillegg, hovedregelen (det som
// nevner et skjult svar, skjules også) og at «Skjul navn» står urørt etter en maske.
// Rendres på tjenersiden (svelte/server) med det ekte innholdet.
import { readFileSync } from 'node:fs'
import { render } from 'svelte/server'
import { afterEach, describe, expect, test } from 'vitest'
import { computeFar } from '../src/derive/far'
import { focusMarks, focusMeetings, focusTags } from '../src/derive/focus'
import { computeLayout } from '../src/derive/layout'
import MapEdge from '../src/map/MapEdge.svelte'
import MapStation from '../src/map/MapStation.svelte'
import { FIXED_BLANK, fixedPillX, maskEdgeStates } from '../src/map/mask'
import { blankAria, UI } from '../src/map/nb'
import { blockedTools, maskBlocked } from '../src/map/rail/blocked'
import { RAIL_UI } from '../src/map/rail/text'
import { buildEdgeViews, buildPortViews, buildStationViews, type EdgeView } from '../src/map/view'
import { pathwaySteps } from '../src/model/graph'
import { loadGraph } from '../src/model/load'
import { loadQuiz } from '../src/quiz/load'
import {
  ALL_NAMES,
  groupsFor,
  NAME_GROUPS,
  MASK_GROUPS,
  MASK_RECIPES,
  maskFor,
  maskKey,
  mentions,
  NEIGHBOUR_GROUPS,
  NEUTRAL_GROUPS,
  parseMaskKey,
  recipeOf,
  resolveMask,
  type ResolvedMask,
  STAGE_BASE,
  stage1Mask,
  stage2Mask,
  stage3Mask,
  stage4Mask,
  examSetMask,
  withHidden,
  withShown,
  withoutShown,
} from '../src/quiz/mask'
import { maskIndex, recipeMask, resolveFor } from '../src/quiz/maskIndex'
import { MASK_LINK_WORDS, parseMaskLink, withoutMaskLink } from '../src/quiz/maskLink'
import { app } from '../src/store/app.svelte'

const { graph } = loadGraph()
const map = computeLayout(graph)
const index = maskIndex(graph)
const areas = loadQuiz().content.areas
const glycolysisArea = areas.find((area) => area.id === 'area-glycolysis')!
/** Temaets veier, fra innholdet (content/questions/areas.yaml). */
const THEME = glycolysisArea.pathways
const themeSet = new Set(THEME)
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

/** Reaksjonene i temaets veier som er tegnet. */
const themeEdges = map.edges.filter((edge) => themeSet.has(edge.pathway))
const themeReactions = [...new Set(themeEdges.map((edge) => edge.reaction))]
const reaction = (id: string) => graph.reactions.get(id)!

afterEach(() => {
  app.setMask(null)
  for (const group of [
    'enzymes',
    'metabolites',
    'routes',
    'structures',
    'regulation',
    'cofactors',
  ] as const) {
    app.setHidden(group, false)
  }
  app.resetRevealed()
})

/* ---------- oppskriftene: hver rad i tabellen i §2.0 ---------- */

describe('oppskriftene (tabellen i SPEC §2.0)', () => {
  const groupsOf = (mask: ReturnType<typeof maskFor>) => new Set(mask.pathways[THEME[0]])

  test('alle oppskrifter gjelder hver av temaets veier, demper resten og har fast lengde', () => {
    for (const recipe of MASK_RECIPES) {
      const mask = maskFor(recipe, THEME)
      expect(mask.recipe).toBe(recipe)
      expect(mask.theme).toEqual(THEME)
      expect(Object.keys(mask.pathways).sort()).toEqual([...THEME].sort())
      expect(mask.dimOthers, recipe).toBe(true)
      expect(mask.fixedBlanks, recipe).toBe(true)
      expect(mask.clickReveals, recipe).toBe(false)
      // Enzymnavn i de dempede naboveiene er skjult i alle trinn.
      expect(mask.others, recipe).toContain('enzymes')
    }
  })

  test('trinn 1–3, alltid: regulering, hastighetsmerke og irreversibel-farge i temaet', () => {
    for (const recipe of ['stage-1', 'stage-2a', 'stage-2b', 'stage-2c', 'stage-3'] as const) {
      const groups = groupsOf(maskFor(recipe, THEME))
      for (const group of STAGE_BASE) expect(groups.has(group), `${recipe} ${group}`).toBe(true)
      expect(groups.has('neutral'), recipe).toBe(false)
      expect(groups.has('step-numbers'), recipe).toBe(false)
      expect(maskFor(recipe, THEME).others).toEqual(NEIGHBOUR_GROUPS)
    }
  })

  test('trinn 1: bare navnet kortet spør om, som tillegg', () => {
    const asked = [maskKey('enzymes', 'some-enzyme')]
    const mask = stage1Mask(THEME, asked)
    expect(groupsOf(mask)).toEqual(new Set(STAGE_BASE))
    expect(mask.hide).toEqual(asked)
    expect(stage1Mask(THEME).hide).toEqual([])
  })

  test('trinn 2: runde A én navnetype, runde B og C alle navn', () => {
    expect(groupsOf(stage2Mask(THEME, 'A'))).toEqual(new Set([...STAGE_BASE, 'enzymes']))
    expect(groupsOf(stage2Mask(THEME, 'A', 'metabolites'))).toEqual(
      new Set([...STAGE_BASE, 'metabolites', 'structures']),
    )
    for (const round of ['B', 'C'] as const) {
      expect(groupsOf(stage2Mask(THEME, round))).toEqual(new Set([...STAGE_BASE, ...ALL_NAMES]))
    }
    expect(stage2Mask(THEME, 'A').recipe).toBe('stage-2a')
    expect(stage2Mask(THEME, 'B').recipe).toBe('stage-2b')
    expect(stage2Mask(THEME, 'C').recipe).toBe('stage-2c')
  })

  test('trinn 3: ikke mer enn første rad; navnene står; runde C kan skjule kofaktorbuen', () => {
    expect(groupsOf(stage3Mask(THEME))).toEqual(new Set(STAGE_BASE))
    const arc = maskKey('cofactors', themeReactions[0])
    expect(stage3Mask(THEME, [arc]).hide).toEqual([arc])
  })

  test('trinn 4 og eksamenssett: alt, som nøytral strek', () => {
    for (const mask of [stage4Mask(THEME), examSetMask(THEME)]) {
      expect(groupsOf(mask)).toEqual(new Set(['neutral']))
      const expanded = groupsFor(mask, [THEME[0]])
      for (const group of MASK_GROUPS) expect(expanded.has(group), group).toBe(true)
    }
    expect(examSetMask(THEME).recipe).toBe('exam-set')
  })

  test('eksamenssett: ingen navn i resten av cellen heller (lukket bok på tvers)', () => {
    // Funnet: navn på planlagte veier og stoffer utenfor temaene sto igjen under settet.
    const outside = groupsFor(examSetMask(THEME), ['some-other-pathway'])
    for (const group of NAME_GROUPS) expect(outside.has(group), group).toBe(true)
    expect(outside.has('neutral')).toBe(true)
    // Trinn 4 for ett tema lar navnene i naboveiene stå, som før.
    expect(groupsFor(stage4Mask(THEME), ['some-other-pathway']).has('metabolites')).toBe(false)
  })

  test('trinn og runde gir oppskriften', () => {
    expect(recipeOf(1)).toBe('stage-1')
    expect(recipeOf(2, 'A')).toBe('stage-2a')
    expect(recipeOf(2, 'B')).toBe('stage-2b')
    expect(recipeOf(2, 'C')).toBe('stage-2c')
    expect(recipeOf(3, 'B')).toBe('stage-3')
    expect(recipeOf(4)).toBe('stage-4')
  })
})

/* ---------- logikken ---------- */

describe('masken per vei, med unntak og tillegg', () => {
  test('nøkler på formen gruppe:id', () => {
    expect(maskKey('enzymes', 'x-y')).toBe('enzymes:x-y')
    expect(parseMaskKey('rate-limiting:a-b')).toEqual({ group: 'rate-limiting', id: 'a-b' })
    expect(parseMaskKey('nope:a')).toBeNull()
    expect(parseMaskKey('enzymes:')).toBeNull()
  })

  test('et mål i temaet følger temaet også når det står i en nabovei', () => {
    const mask = stage3Mask(THEME)
    const outside = 'some-other-pathway'
    expect(groupsFor(mask, [outside])).toEqual(new Set(NEIGHBOUR_GROUPS))
    expect(groupsFor(mask, [outside, THEME[0]])).toEqual(new Set(STAGE_BASE))
    expect(groupsFor(mask, [])).toEqual(new Set(NEIGHBOUR_GROUPS))
    expect(NEUTRAL_GROUPS).not.toContain('neutral')
  })

  test('trinn 3: alle enzymnavn i temaet står, enzymnavn bare i naboveiene er skjult', () => {
    const resolved = recipeMask(graph, 'stage-3', THEME)
    const themeEnzymes = new Set(
      THEME.flatMap((id) =>
        pathwaySteps(graph, id).flatMap((s) => (s.enzyme ? [s.enzyme.id] : [])),
      ),
    )
    expect(themeEnzymes.size).toBeGreaterThan(5)
    for (const id of themeEnzymes) expect(resolved.hides('enzymes', id), id).toBe(false)
    const neighbour = [...graph.enzymes.keys()].find(
      (id) => index.homes('enzymes', id).length > 0 && !themeEnzymes.has(id),
    )!
    expect(resolved.hides('enzymes', neighbour)).toBe(true)
  })

  test('regulering, hastighetsmerke og irreversibilitet spørres fra innholdet', () => {
    const resolved = recipeMask(graph, 'stage-3', THEME)
    const regulated = themeReactions.filter((id) => reaction(id).regulation.length > 0)
    const rate = themeReactions.filter((id) => reaction(id).flags.includes('rate-limiting'))
    const irreversible = themeReactions.filter((id) => !reaction(id).reversible)
    expect(regulated.length).toBeGreaterThan(0)
    expect(irreversible.length).toBeGreaterThan(0)
    for (const id of regulated) expect(resolved.hides('regulation', id), id).toBe(true)
    for (const id of rate) expect(resolved.hides('rate-limiting', id), id).toBe(true)
    for (const id of irreversible) expect(resolved.hides('irreversible', id), id).toBe(true)
    for (const id of themeReactions) {
      expect(resolved.hides('step-numbers', id)).toBe(false)
      expect(resolved.hides('cofactors', id)).toBe(false)
    }
  })

  test('unntak avdekker, tillegg skjuler, og unntak går foran', () => {
    const enzyme = pathwaySteps(graph, THEME[0]).find((s) => s.enzyme)!.enzyme!.id
    const metabolite = pathwaySteps(graph, THEME[0])[0].substrates[0].m
    const base = maskFor('stage-2c', THEME)
    expect(resolveFor(graph, base).hides('enzymes', enzyme)).toBe(true)
    const shown = withShown(base, [maskKey('enzymes', enzyme)])
    expect(resolveFor(graph, shown).hides('enzymes', enzyme)).toBe(false)
    expect(resolveFor(graph, withoutShown(shown)).hides('enzymes', enzyme)).toBe(true)
    // «Bare dette stoffnavnet er skjult»: trinn 3 med ett stoff som tillegg.
    const one = withHidden(stage3Mask(THEME), [maskKey('metabolites', metabolite)])
    const resolved = resolveFor(graph, one)
    expect(resolved.hides('metabolites', metabolite)).toBe(true)
    // Strukturformelen følger stoffnavnet som tillegg: tegningen røper navnet.
    expect(resolved.hides('structures', metabolite)).toBe(true)
    const other = pathwaySteps(graph, THEME[0])[1].products[0].m
    expect(resolved.hides('metabolites', other)).toBe(false)
    // Et tillegg tar bort et unntak for samme mål.
    const again = withHidden(shown, [maskKey('enzymes', enzyme)])
    expect(resolveFor(graph, again).hides('enzymes', enzyme)).toBe(true)
  })

  test('nøytral strek: alt i temaet, også nøklet på vei-id', () => {
    const resolved = recipeMask(graph, 'stage-4', THEME)
    for (const id of themeReactions) {
      for (const group of ['neutral', ...NEUTRAL_GROUPS.filter((g) => g !== 'routes')] as const) {
        if (['metabolites', 'enzymes', 'structures'].includes(group)) continue
        expect(resolved.hides(group, id), `${group} ${id}`).toBe(true)
      }
    }
    for (const id of THEME) {
      expect(resolved.hides('neutral', id)).toBe(true)
      expect(resolved.hides('routes', id)).toBe(true)
    }
  })
})

/* ---------- hovedregelen ---------- */

/** Svarene: navnene masken skjuler i temaet. */
function answers(resolved: ResolvedMask): readonly string[] {
  return resolved.hiddenNames
}

const nameOfPathway = (id: string) => graph.pathways.get(id)?.name.nb ?? id

describe('hovedregelen: det som nevner et skjult svar, skjules', () => {
  test('ord sammenlignes uten store bokstaver; korte navn som hele ord', () => {
    expect(mentions('Fra Glukose-1-fosfat', 'glukose')).toBe(true)
    expect(mentions('til PFK-2/FBPase-2', 'PFK')).toBe(true)
    expect(mentions('APFK', 'PFK')).toBe(false)
    expect(mentions('noe annet', 'glukose')).toBe(false)
  })

  for (const recipe of ['stage-2a', 'stage-2b', 'stage-2c', 'stage-4'] as const) {
    test(`${recipe}: synlige navn på kartet nevner ingen skjulte svar`, () => {
      const resolved = recipeMask(graph, recipe, THEME)
      const hidden = answers(resolved)
      expect(hidden.length).toBeGreaterThan(0)
      const leaks: string[] = []
      const check = (where: string, text: string) => {
        for (const name of hidden)
          if (mentions(text, name)) leaks.push(`${where}: «${text}» ~ ${name}`)
      }
      // Stasjonsnavnene (og forkortelsene).
      for (const s of buildStationViews(graph, map)) {
        if (resolved.hides('metabolites', s.metabolite.id)) continue
        check('stasjon', [s.name, s.abbr ?? '', s.midName ?? ''].join(' '))
      }
      // Veinavnene på kartet og i nivået «celle».
      for (const id of graph.pathways.keys()) {
        if (!resolved.hides('routes', id)) check('vei', nameOfPathway(id))
      }
      // Stubbene: samme regel som MapCanvas (veien de fører til, nøytral eier, teksten).
      for (const p of buildPortViews(graph, map)) {
        const blank =
          resolved.hides('routes', p.port.toPathway) ||
          resolved.hides('neutral', p.port.owner) ||
          resolved.mentionsHidden(p.port.label)
        if (!blank) check('stubb', p.port.label)
      }
      // Merkene ved fokus («fra …»): veinavnet står bare når det ikke er skjult.
      const marks = focusMarks(graph, map, new Set(THEME))
      for (const tag of focusTags(map, focusMeetings(graph, map, marks))) {
        if (!resolved.hides('routes', tag.pathway)) check('fokusmerke', nameOfPathway(tag.pathway))
      }
      // Landemerkene i nivået «celle».
      const far = computeFar(graph, map)
      for (const landmark of far.landmarks) {
        if (!resolved.hides('metabolites', landmark.metabolite))
          check('landemerke', landmark.name.text)
      }
      expect(leaks).toEqual([])
    })
  }

  test('trinn 3: et generisk navn i en nabovei blanker ikke enzymnavn i temaet', () => {
    const resolved = recipeMask(graph, 'stage-3', THEME)
    // Bare svarene (skjult i temaet eller som tillegg) teller i hovedregelen.
    expect(answers(resolved)).toEqual([])
    for (const name of ['metabolites', 'enzymes', 'routes'] as const) {
      for (const id of index.names(name).keys()) {
        const homes = index.homes(name, id)
        if (homes.some((home) => themeSet.has(home))) expect(resolved.hides(name, id)).toBe(false)
      }
    }
  })
})

/* ---------- tegningen med masken (rendret) ---------- */

/** Teksten en seende eller en skjermleser får: tekstnoder, aria-label og title. */
function readable(html: string): string {
  const labels = [...html.matchAll(/(?:aria-label|title)="([^"]*)"/g)].map((m) => m[1])
  const text = html
    .replace(/<title>[\s\S]*?<\/title>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
  return [text, ...labels].join(' \n ')
}

function edgeViews(): EdgeView[] {
  const states = maskEdgeStates(
    map.edges.map((edge) => edge.reaction),
    new Map(),
    (group, id) => app.isHidden(group, id),
  )
  return buildEdgeViews(graph, map, states).filter((view) => themeSet.has(view.edge.pathway))
}

function renderEdge(view: EdgeView): string {
  return render(MapEdge, {
    props: {
      view,
      selected: false,
      enzymeSelected: false,
      nameHidden: view.enzyme ? app.isHidden('enzymes', view.enzyme.id) : false,
      step: 'near',
    },
  }).body
}

describe('pilene med masken', () => {
  test('trinn 2 runde C: ingen enzymnavn, isoenzymundertekster eller stoffnavn slipper gjennom', () => {
    app.setMask(recipeMask(graph, 'stage-2c', THEME))
    const hidden = answers(app.mask!)
    for (const view of edgeViews()) {
      const shown = readable(renderEdge(view))
      for (const line of view.lines) expect(shown, view.reaction.id).not.toContain(`>${line}<`)
      for (const name of hidden) {
        expect(mentions(shown, name), `${view.reaction.id} nevner ${name}`).toBe(false)
      }
    }
  })

  test('trinn 1–3: ingen reguleringstegn, ingen rombe, ingen irreversibel-farge', () => {
    app.setMask(recipeMask(graph, 'stage-3', THEME))
    const views = edgeViews()
    expect(views.length).toBeGreaterThan(5)
    for (const view of views) {
      expect(view.irreversible, view.reaction.id).toBe(false)
      expect(view.rateLimiting, view.reaction.id).toBe(false)
      const html = renderEdge(view)
      expect(html).not.toContain('mk-chip')
      expect(html).not.toContain('mk-irreversible')
      expect(html).not.toContain('mk-rate-limiting')
      // Navnene står i trinn 3.
      if (view.enzyme && view.block) expect(html).toContain(view.lines[0])
    }
  })

  test('trinn 4: nøytral strek uten navn, buer, trinnumre, «×n» eller dobbeltspor', () => {
    app.setMask(recipeMask(graph, 'stage-4', THEME))
    const hidden = answers(app.mask!)
    for (const view of edgeViews()) {
      expect(view.multiple, view.reaction.id).toBe(false)
      const html = renderEdge(view)
      const shown = readable(html)
      expect(html).not.toContain('mk-cofactor-arc')
      expect(html).not.toContain('mk-times')
      expect(html).not.toContain('mk-chip')
      expect(html).toContain('mk-neutral')
      expect(shown).not.toMatch(new RegExp(`Trinn ${view.edge.number}\\b`))
      expect(shown).not.toMatch(new RegExp(`>\\s*${view.edge.number}\\s*<`))
      for (const name of hidden) expect(mentions(shown, name), name).toBe(false)
    }
  })

  test('uten maske tegnes pilene som før', () => {
    const plain = buildEdgeViews(graph, map).filter((v) => themeSet.has(v.edge.pathway))
    const now = edgeViews()
    expect(now.map((v) => [v.irreversible, v.rateLimiting, v.multiple])).toEqual(
      plain.map((v) => [v.irreversible, v.rateLimiting, v.multiple]),
    )
    expect(maskEdgeStates(['x'], new Map(), () => false).size).toBe(0)
  })
})

describe('blanke etiketter med fast lengde', () => {
  const widths = (html: string) =>
    [...html.matchAll(/class="mk-hidden-pill[^"]*"[^>]*width="([\d.]+)"/g)].map((m) => Number(m[1]))
  const stations = buildStationViews(graph, map)

  test('under masken har alle blanke stoffnavn samme bredde', () => {
    app.setMask(recipeMask(graph, 'stage-2c', THEME))
    const seen = new Set<number>()
    for (const view of stations.filter((s) => themeSet.has(s.node.owner))) {
      const html = render(MapStation, {
        props: {
          view,
          selected: false,
          nameHidden: app.isHidden('metabolites', view.metabolite.id),
        },
      }).body
      for (const w of widths(html)) seen.add(w)
      expect(readable(html)).not.toContain(view.name)
    }
    expect([...seen]).toEqual([FIXED_BLANK.station])
  })

  test('«Skjul navn» utenfor økt ser ut som før: kort etikett der forkortelsen står', () => {
    app.setHidden('metabolites', true)
    const seen = new Set<number>()
    for (const view of stations) {
      const html = render(MapStation, {
        props: {
          view,
          selected: false,
          nameHidden: app.isHidden('metabolites', view.metabolite.id),
        },
      }).body
      for (const w of widths(html)) seen.add(w)
    }
    expect(seen.size).toBeGreaterThan(1)
  })

  test('stubbene: samme bredde, i samme ende som etiketten', () => {
    expect(fixedPillX({ x: 0, w: 140 }, 72)).toBe(0)
    expect(fixedPillX({ x: -140, w: 140 }, 72)).toBe(-72)
    expect(fixedPillX({ x: -70, w: 140 }, 72)).toBe(-36)
  })
})

/* ---------- «Skjul navn» og appen ---------- */

describe('«Skjul navn» står urørt etter en maske', () => {
  test('valget, det som var avslørt, og lagringen er som før', () => {
    app.setHidden('enzymes', true)
    app.setHidden('routes', true)
    app.reveal('enzymes', 'some-enzyme')
    const before = { ...app.hidden }
    app.setMask(recipeMask(graph, 'stage-2c', THEME))
    // Masken avgjør alene mens den står: veinavnene i temaet står (trinn 2), selv om
    // «Skjul navn» har skjult dem.
    expect(app.isHidden('routes', 'glycolysis')).toBe(false)
    // Det som avsløres under masken, hører til økten.
    const station = pathwaySteps(graph, THEME[0])[0].substrates[0].m
    expect(app.isHidden('metabolites', station)).toBe(true)
    app.reveal('metabolites', station)
    expect(app.isHidden('metabolites', station)).toBe(false)
    expect(app.isRevealed('enzymes', 'some-enzyme')).toBe(false)
    app.setMask(null)
    expect(app.hidden).toEqual(before)
    expect(app.isRevealed('enzymes', 'some-enzyme')).toBe(true)
    expect(app.isRevealed('metabolites', station)).toBe(false)
    expect(app.isHidden('routes', 'glycolysis')).toBe(true)
    expect(app.isHidden('metabolites', station)).toBe(false)
  })

  test('nye grupper er aldri skjult uten maske', () => {
    app.setHidden('enzymes', true)
    for (const group of [
      'regulation',
      'rate-limiting',
      'irreversible',
      'step-numbers',
      'neutral',
    ] as const) {
      expect(app.isHidden(group, themeReactions[0])).toBe(false)
      expect(app.blanking(group)).toBe(false)
    }
    expect(app.blanking('enzymes')).toBe(true)
    expect(app.fixedBlanks).toBe(false)
    expect(app.mentionsHidden('glykolysen')).toBe(false)
  })

  test('et klikk under masken meldes uten å avsløre', () => {
    app.setMask(recipeMask(graph, 'stage-2c', THEME))
    app.noteMaskClick({ group: 'enzymes', kind: null, id: 'x' })
    app.noteMaskClick({ group: null, kind: 'reaction', id: 'y' })
    expect(app.maskClick).toMatchObject({ kind: 'reaction', id: 'y', seq: 2 })
    app.setMask(null)
    expect(app.maskClick).toBeNull()
  })

  test('«Skjul navn», «Følg», «Fokus» og «Moduluke» er slått av i skinnen med begrunnelse', () => {
    const none = blockedTools({ quiz: false, journey: false })
    expect(maskBlocked(none, false)).toBe(none)
    expect(maskBlocked(none, true)).toEqual({
      hide: RAIL_UI.hideInMask,
      follow: RAIL_UI.followInMask,
      focus: RAIL_UI.focusInMask,
      week: RAIL_UI.weekInMask,
    })
    const view = read('src/views/MapView.svelte')
    expect(view).toContain('maskBlocked(')
    expect(view).toContain("id: 'mask'")
    // Merket nevner oppskriften, ikke temaet.
    expect(RAIL_UI.maskChip(RAIL_UI.maskRecipes['stage-4'])).toBe('Maske: trinn 4')
  })
})

/* ---------- utviklerinngangen ---------- */

describe('kontrollinngangen i adressen (midlertidig)', () => {
  test('oppskrift, veier, navnetype, tillegg og unntak', () => {
    expect(parseMaskLink('#/kart')).toBeNull()
    expect(parseMaskLink('#/kart?maske=trinn2c')).toBeNull()
    expect(parseMaskLink('#/kart?maske=ukjent&maskeveier=glycolysis')).toBeNull()
    const link = parseMaskLink(
      '#/kart?maske=trinn2a&maskeveier=glycolysis,area-glycolysis&maskenavn=stoffer&maskeskjul=enzymes:a,feil&maskevis=routes:b',
    )!
    expect(link.recipe).toBe('stage-2a')
    expect(link.pathways).toEqual(['glycolysis', 'area-glycolysis'])
    expect(link.options.names).toBe('metabolites')
    expect(link.options.asked).toEqual(['enzymes:a'])
    expect(link.show).toEqual(['routes:b'])
    expect(new Set(Object.values(MASK_LINK_WORDS))).toEqual(new Set(MASK_RECIPES))
  })

  test('kolliderer ikke med adressene i §3.5 eller kartets egne, og fjernes rent', () => {
    for (const word of ['ov', 'trinn', 'tema', 'fokus', 'utvid', 'moduluke', 'modus', 'reise']) {
      expect(read('src/quiz/maskLink.ts')).not.toMatch(new RegExp(`PARAM = '${word}'`))
    }
    expect(withoutMaskLink('#/kart?moduluke=13&maske=trinn4&maskeveier=glycolysis')).toBe(
      '#/kart?moduluke=13',
    )
    expect(withoutMaskLink('#/kart?maske=trinn4&maskeveier=glycolysis')).toBe('#/kart')
    expect(read('docs/prosjekt.md')).toContain('maskeveier=')
  })
})

test('masken nøkler det nye på reaksjons-id og bruker samme grupper som «Skjul navn»', () => {
  const resolved = resolveMask(maskFor('stage-1', THEME), index)
  expect(resolved.any('enzymes')).toBe(true)
  expect(resolved.any('step-numbers')).toBe(false)
  expect(MASK_GROUPS.slice(0, 4)).toEqual(['metabolites', 'enzymes', 'routes', 'structures'])
})

/* ---------- rettingene etter kontrollen av Ø2 ---------- */

describe('rettinger etter kontrollen', () => {
  const pfk1 = reaction('pfk1')
  const pfk1View = () => edgeViews().find((view) => view.reaction.id === 'pfk1')!

  test('uten maske: kolonnevalgene «regulering» og «kofaktorer» i banearket rører ikke kartet', () => {
    app.setHidden('regulation', true)
    app.setHidden('cofactors', true)
    for (const id of themeReactions) {
      expect(app.isHidden('regulation', id), id).toBe(false)
      expect(app.isHidden('cofactors', id), id).toBe(false)
    }
    expect(app.blanking('regulation')).toBe(false)
    expect(app.blanking('cofactors')).toBe(false)
    expect(pfk1.regulation.length).toBeGreaterThan(0)
    const html = renderEdge(pfk1View())
    expect(html).toContain('mk-chip')
    expect(html).toContain('mk-cofactor')
    // Banearket leser fortsatt valget selv.
    expect(app.hidden.regulation).toBe(true)
  })

  test('«Moduluke» er slått av og ukemerket står ikke under masken', () => {
    expect(maskBlocked({}, true).week).toBe(RAIL_UI.weekInMask)
    const view = read('src/views/MapView.svelte')
    expect(view).toContain('const week = mask ? null : app.week')
    expect(view).toContain('app.week && !app.mask')
  })

  test('nøkler med ukjent id fanges: enzymes:hexokinase er reaksjonen, ikke enzymet', () => {
    const wrong = resolveFor(graph, stage1Mask(THEME, [maskKey('enzymes', 'hexokinase')]))
    expect(wrong.unknownKeys).toEqual(['enzymes:hexokinase'])
    expect(wrong.hides('enzymes', 'hexokinase-enzyme')).toBe(false)
    const right = resolveFor(graph, stage1Mask(THEME, [maskKey('enzymes', 'hexokinase-enzyme')]))
    expect(right.unknownKeys).toEqual([])
    expect(right.hides('enzymes', 'hexokinase-enzyme')).toBe(true)
    for (const path of ['docs/prosjekt.md', 'src/quiz/maskLink.ts']) {
      expect(read(path)).toContain('maskeskjul=enzymes:hexokinase-enzyme')
      expect(read(path)).not.toMatch(/enzymes:hexokinase(?!-enzyme)/)
    }
  })

  test('naboveiene: ingen rombe, irreversibel-farge eller regulering i noe trinn', () => {
    const neighbourEdges = map.edges.filter((edge) => !themeSet.has(edge.pathway))
    const flagged = neighbourEdges
      .map((edge) => reaction(edge.reaction))
      .filter((r) => !r.reversible || r.flags.includes('rate-limiting'))
    expect(flagged.map((r) => r.id)).toContain('fbpase1')
    for (const recipe of MASK_RECIPES) {
      app.setMask(recipeMask(graph, recipe, THEME))
      const states = maskEdgeStates(
        map.edges.map((edge) => edge.reaction),
        new Map(),
        (group, id) => app.isHidden(group, id),
      )
      for (const view of buildEdgeViews(graph, map, states)) {
        if (themeSet.has(view.edge.pathway)) continue
        expect(view.irreversible, `${recipe} ${view.reaction.id}`).toBe(false)
        expect(view.rateLimiting, `${recipe} ${view.reaction.id}`).toBe(false)
      }
      expect(app.isHidden('regulation', 'fbpase1'), recipe).toBe(true)
    }
  })

  test('regulatornavn: F2,6BP og veien som regulerer det, er blanke; ATP ved temaets trinn står', () => {
    expect(pfk1.regulation.map((r) => r.by)).toContain('fructose-2-6-bisphosphate')
    for (const recipe of MASK_RECIPES) {
      const resolved = recipeMask(graph, recipe, THEME)
      expect(resolved.hides('metabolites', 'fructose-2-6-bisphosphate'), recipe).toBe(true)
      expect(resolved.hides('structures', 'fructose-2-6-bisphosphate'), recipe).toBe(true)
      expect(resolved.hides('routes', 'f26bp-regulation'), recipe).toBe(true)
      // Stoffer som står i temaets trinn (ATP ved PFK-1), er ikke skjult som regulator.
      expect(resolved.regulators, recipe).not.toContain('atp')
      // Et engelsk synonym blanker ikke en nabovei: sitrat regulerer PFK-1, sitronsyresyklusen står.
      if (recipe === 'stage-3') expect(resolved.hides('routes', 'tca-cycle')).toBe(false)
    }
    // Trinn 3: navnene i temaet står fortsatt (også ATP på kofaktorbuen).
    const stage3 = recipeMask(graph, 'stage-3', THEME)
    expect(stage3.hides('metabolites', 'atp')).toBe(false)
    // Veinavnet står ikke i et fokusmerke (MapCanvas spør isHidden('routes', …)).
    app.setMask(stage3)
    expect(app.isHidden('routes', 'f26bp-regulation')).toBe(true)
  })

  test('trinn 4: ingen merker der naboveiene møter temaet', () => {
    app.setMask(recipeMask(graph, 'stage-4', THEME))
    for (const id of THEME) expect(app.isHidden('neutral', id)).toBe(true)
    const canvas = read('src/map/MapCanvas.svelte')
    expect(canvas).toContain('if (app.mask && focusTagMasked(tag)) return []')
    // Trinn 3 tegner ikke nøytralt: merkene står (med «skjult vei» der navnet er skjult).
    app.setMask(recipeMask(graph, 'stage-3', THEME))
    for (const id of THEME) expect(app.isHidden('neutral', id)).toBe(false)
  })

  test('trinn 4: én nøytral strek, uten pilhoder og uten trinnringer', () => {
    app.setMask(recipeMask(graph, 'stage-4', THEME))
    const views = edgeViews()
    expect(views.length).toBeGreaterThan(5)
    for (const view of views) {
      expect(view.heads, view.reaction.id).toEqual([])
      expect(view.showBadge, view.reaction.id).toBe(false)
      expect(renderEdge(view)).not.toContain('mk-badge-shape')
    }
    expect(read('src/map/map.css')).toMatch(/\.mk-edge\.mk-neutral \{[^}]*--c:/)
    // Uten maske har pilene hoder og trinnummer som før.
    app.setMask(null)
    expect(edgeViews().every((view) => view.heads.length > 0)).toBe(true)
  })

  test('app.reveal under masken avdekker også det hovedregelen blanket for det svaret', () => {
    app.setMask(recipeMask(graph, 'stage-2c', THEME))
    const resolved = app.mask!
    const mentioned = [...index.names('metabolites').keys()].filter(
      (id) => resolved.sources('metabolites', id).length > 0,
    )
    expect(mentioned.length).toBeGreaterThan(0)
    for (const id of mentioned) {
      expect(app.isHidden('metabolites', id), id).toBe(true)
      expect(resolved.direct('metabolites', id), id).toBe(false)
    }
    // Et stoff der det norske navnet selv nevner svaret (UDP-glukose nevner glukose).
    const target = mentioned.find((id) => app.mentionsHidden(graph.metabolites.get(id)!.name.nb))!
    expect(target).toBeDefined()
    const label = graph.metabolites.get(target)!.name.nb
    expect(app.mentionsHidden(label)).toBe(true)
    for (const source of resolved.sources('metabolites', target)) {
      const parsed = parseMaskKey(source)!
      app.reveal(parsed.group, parsed.id)
    }
    expect(app.isHidden('metabolites', target)).toBe(false)
    expect(app.mentionsHidden(label)).toBe(false)
    // Svaret selv og det som er skjult direkte, er avslørt bare der det er bedt om.
    const station = pathwaySteps(graph, THEME[0])[2].substrates[0].m
    expect(app.isHidden('metabolites', station)).toBe(true)
  })

  test('detaljpanelet kan slippes til under masken («Les mer» etter svar)', () => {
    app.setMask(recipeMask(graph, 'stage-2c', THEME))
    expect(app.maskPanel).toBe(false)
    app.maskPanel = true
    app.setMask(recipeMask(graph, 'stage-3', THEME))
    expect(app.maskPanel).toBe(false)
    expect(read('src/views/MapView.svelte')).toContain('(app.mask === null || app.maskPanel)')
  })

  test('skjermleserteksten lover ikke at et klikk viser navnet under masken', () => {
    expect(blankAria(UI.hiddenName, false)).toBe('Skjult navn.')
    expect(blankAria(UI.hiddenRoute, false)).not.toContain('Klikk')
    expect(blankAria(UI.hiddenMetabolite, true)).toBe(UI.hiddenMetabolite)
    const view = buildStationViews(graph, map).find((s) => themeSet.has(s.node.owner))!
    const label = () =>
      render(MapStation, {
        props: {
          view,
          selected: false,
          nameHidden: app.isHidden('metabolites', view.metabolite.id),
        },
      }).body
    app.setMask(recipeMask(graph, 'stage-2c', THEME))
    expect(app.isHidden('metabolites', view.metabolite.id)).toBe(true)
    expect(label()).not.toContain('Klikk for å vise')
    app.setMask(null)
    app.setHidden('metabolites', true)
    expect(label()).toContain('Klikk for å vise')
    // Landemerkene i nivået «celle» og merkene ved fokus lover heller ikke noe klikket ikke gjør.
    const canvas = read('src/map/MapCanvas.svelte')
    expect(canvas).toContain('? blankAria(UI.hiddenMetabolite, app.clickReveals)')
    expect(canvas).toContain('aria-label={app.mask ? placed.text :')
    expect(canvas).not.toMatch(/(?<![(\w])UI\.hidden(Name|Route|Metabolite|Structure)\b/)
  })
})
