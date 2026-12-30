// Rettelsene etter kontrollen av etappene Ø4 og Ø5 (trinn 1 og trinn 3 i kartet). Én eller
// flere tester per rettet funn. Fasitene kommer fra innholdet; testene sjekker at koden leser
// dem riktig, ikke hva de er.
import { readFileSync } from 'node:fs'
import { render } from 'svelte/server'
import { describe, expect, test } from 'vitest'
import { pathwaySteps } from '../src/model/graph'
import { loadGraph } from '../src/model/load'
import {
  backLines,
  cardReservations,
  cardSource,
  cardView,
  examReactionOf,
  mainSides,
  revealTargets,
  walkStopOf,
} from '../src/quiz/cardTask'
import { loadCatalog } from '../src/quiz/catalog'
import { maskKey } from '../src/quiz/mask'
import { fullNames, hasAbbreviatedPart, isRomanNumeral, standardOf } from '../src/quiz/nameCheck'
import { practice } from '../src/quiz/practice.svelte'
import { allNameTargets, notLecturedParts, themePathways } from '../src/quiz/practiceContext'
import {
  buildStep3Round,
  exampleTask,
  stairOfArea,
  walkPathwayOf,
  walkStops,
} from '../src/quiz/practiceStart'
import { PRACTICE_UI } from '../src/quiz/practiceText'
import { emptyProgress, markExampleShown, recordAnswers, regradeTask } from '../src/quiz/progress'
import {
  checkRoundA,
  checkRoundB,
  regItemOf,
  regulationElsewhere,
  rowReservations,
  rowSource,
  targetRows,
} from '../src/quiz/regTask'
import type { RegulationItem } from '../src/quiz/regulation'
import {
  advance,
  checkItem,
  type Session,
  showWhy,
  skipWhy,
  startSession,
  whyDone,
} from '../src/quiz/session'
import { buildStairs } from '../src/quiz/stair'
import RegTask from '../src/quiz/ui/RegTask.svelte'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

const graph = loadGraph().graph
const catalog = loadCatalog()
const stairs = buildStairs(graph, catalog, null)
const now = new Date(2026, 10, 20, 12)
const cardsById = new Map(catalog.cards.map((card) => [card.id, card]))
const everywhere = (): boolean => true

function item(key: string): RegulationItem {
  const found = regItemOf(catalog, key, null)
  if (!found) throw new Error(`Fant ikke ${key}`)
  return found
}

/* ---------- trinn 1: svaret står ikke avslørt på neste kort ---------- */

describe('trinn 1: det «Vis svar» fylte inn, skjules igjen ved vurdering', () => {
  test('revealTargets gir nøklene og strukturformelen for et stoff', () => {
    expect(revealTargets([maskKey('metabolites', 'pyruvate'), maskKey('enzymes', 'x')])).toEqual([
      { group: 'metabolites', id: 'pyruvate' },
      { group: 'structures', id: 'pyruvate' },
      { group: 'enzymes', id: 'x' },
    ])
  })

  test('de to F2,6BP-trinnene spør om samme enzym: samme maske, så skjulingen må skje i rate()', () => {
    // Uten eksamensnivåer: der har begge trinnene kort.
    const full = buildStairs(graph, { ...catalog, depth: null }, null)
    const area = stairOfArea(full, 'area-gluconeogenesis')!
    const pfk2Cards = area.steps[0].tasks
      .map((task) => cardsById.get(task.key)!)
      .filter((card) => card.kind === 'enzyme-of')
      .map((card) => cardView(graph, card, everywhere))
      .filter((view) => view.asked.length === 1)
    const byAsked = new Map<string, number>()
    for (const view of pfk2Cards) byAsked.set(view.asked[0], (byAsked.get(view.asked[0]) ?? 0) + 1)
    expect([...byAsked.values()].some((count) => count > 1)).toBe(true)
    const task = read('src/quiz/ui/CardTask.svelte')
    // Ikke lenger bare i trinn 3: unfill() kjører for hvert vurdert kort.
    expect(task).not.toContain('if (step === 3 && view) {')
    expect(task).toMatch(/quizProgress\.card\([\s\S]{0,120}\n\s*unfill\(\)/)
    expect(task).toContain('app.conceal(target.group, target.id)')
  })
})

/* ---------- trinn 1: transport og kompartment ---------- */

describe('trinn 1: kartet røper ikke svaret på transport- og kompartmentkort', () => {
  test('transport: stoffet som flyttes, er svaret og skjules', () => {
    expect(mainSides(graph, 'malate-export')).toContain('malate')
    for (const card of catalog.cards.filter((c) => c.kind === 'reaction-of' && c.reactionId)) {
      const reaction = graph.reactions.get(card.reactionId!)!
      const hasMain = reaction.participants.some((p) => p.role === 'main')
      if (!hasMain) continue
      expect(cardView(graph, card, everywhere).asked.length, card.id).toBeGreaterThan(0)
    }
  })

  test('kompartmentkort: navnene på kompartmentene er blanke til «Vis svar»', () => {
    const compartment = catalog.cards.find((card) => card.kind === 'compartment-pathway')!
    expect(cardView(graph, compartment, everywhere).hideRegions).toBe(true)
    expect(cardView(graph, compartment, everywhere).asked).toEqual([])
    const enzymeOf = catalog.cards.find((card) => card.kind === 'enzyme-of')!
    expect(cardView(graph, enzymeOf, everywhere).hideRegions).toBe(false)
    const canvas = read('src/map/MapCanvas.svelte')
    expect(canvas).toContain('{#if hideRegionNames}')
    expect(canvas).toContain('{#if cellArt && !hideRegionNames}')
    const view = read('src/views/MapView.svelte')
    expect(view).toContain('hideRegionNames={regionsHidden}')
    expect(view).toContain("practice.session?.phase.kind === 'ask'")
  })

  test('«ikke tegnet»: én ordlyd, og ingen påstand om at veien er svakt markert', () => {
    expect(PRACTICE_UI.notOnMapLine).not.toMatch(/svakt markert/)
    expect(PRACTICE_UI.themeNotDrawn).not.toMatch(/svakt markert/)
    expect(PRACTICE_UI.notOnMapLine.split(':')[0]).toBe(PRACTICE_UI.themeNotDrawn.split(':')[0])
  })
})

/* ---------- trinn 1: kilden og tilleggene på baksiden ---------- */

describe('trinn 1 og runde C: kilden og «tillegg» på baksiden', () => {
  test('vitaminkort viser ingen sidehenvisning og ingen eksamenslinje fra ankertrinnet', () => {
    const vitamins = catalog.cards.filter((card) => card.kind === 'vitamin')
    expect(vitamins.length).toBeGreaterThan(0)
    for (const card of vitamins) {
      expect(cardSource(graph, card), card.id).toBeNull()
      expect(examReactionOf(card), card.id).toBeUndefined()
    }
    const other = cardsById.get('card:enzyme-of:hexokinase')!
    expect(examReactionOf(other)).toBe(other.reactionId)
  })

  test('kofaktorkort leser enzymets kilde før trinnets', () => {
    for (const card of catalog.cards.filter((c) => c.kind === 'cofactors')) {
      const reaction = graph.reactions.get(card.reactionId!)!
      const enzyme = graph.enzymes.get(reaction.enzyme!)!
      const own = enzyme.review.sources.find((ref) => ref.loc) ?? enzyme.review.sources[0]
      if (!own) continue
      const source = graph.sources.get(own.source)
      const title = (source?.short ?? source?.citation ?? own.source).trim().replace(/[.\s]+$/, '')
      expect(cardSource(graph, card), card.id).toContain(title)
    }
  })

  test('reguleringskort: notatet fra `contested` står med «tillegg» og regulatoren det gjelder', () => {
    let flagged = 0
    for (const card of catalog.cards.filter((c) => c.kind === 'regulators')) {
      const entries = card.area.contested.filter((entry) => entry.reaction === card.reactionId)
      const lines = backLines(graph, card, card.back)
      for (const entry of entries) {
        const line = lines.find((candidate) => candidate.text === entry.note)
        if (!line) continue
        flagged += 1
        expect(line.contested, card.id).toBeDefined()
        expect(line.contested!.regulators).toContain(graph.metabolites.get(entry.by)!.name.nb)
      }
      // Linjer som ikke er notater fra `contested`, får ikke merket.
      for (const line of lines.filter((l) => !entries.some((e) => e.note === l.text))) {
        expect(line.contested).toBeUndefined()
      }
    }
    expect(flagged).toBeGreaterThan(0)
    expect(read('src/quiz/ui/CardTask.svelte')).toContain('{#if line.contested}')
  })
})

describe('runde C: forbeholdet i trinnets notat står på reguleringskortet', () => {
  test('card:regulators med «Ikke fra forelesning» i notatet får linjene; andre kort ingen', () => {
    const regulators = catalog.cards.filter((card) => card.kind === 'regulators')
    const reserved = regulators.filter((card) => cardReservations(graph, card).length > 0)
    expect(reserved.length).toBeGreaterThan(0)
    for (const card of reserved) {
      for (const line of cardReservations(graph, card))
        expect(line).toMatch(/^Ikke fra forelesning/)
    }
    const other = cardsById.get('card:enzyme-of:hexokinase')!
    expect(cardReservations(graph, other)).toEqual([])
    expect(read('src/quiz/ui/CardTask.svelte')).toContain('{#each reservations as reservation')
  })
})

/* ---------- første gang: turen langs veien ---------- */

describe('«Se veien først» uten reise: hovedveien i veiens retning', () => {
  const area = stairOfArea(stairs, 'area-gluconeogenesis')!
  const theme = themePathways(graph, catalog, area.area, null)

  test('turen går bare langs hovedveien, uten glykolysens trinn fra Cori-syklusen', () => {
    const pathway = walkPathwayOf(graph, theme, everywhere)
    expect(pathway).toBe(theme[0])
    const stops = walkStops(graph, theme, everywhere)
    expect(stops).toEqual(pathwaySteps(graph, pathway!).map((step) => step.reaction.id))
    // Trinnene glukoneogenesen omgår, hører ikke til turen.
    const own = new Set(pathwaySteps(graph, pathway!).map((step) => step.reaction.id))
    for (const id of stops) expect(own.has(id)).toBe(true)
  })

  test('baklengs trinn: ligningen i veiens retning og veiens eget notat, aldri forovertekst', () => {
    const pathway = theme[0]
    for (const step of pathwaySteps(graph, pathway)) {
      const stop = walkStopOf(graph, pathway, step.reaction.id)!
      expect(stop.number).toBe(step.number)
      expect(stop.reverse).toBe(step.step.dir === 'reverse')
      if (step.step.note) expect(stop.line).toBe(step.step.note.trim())
      else if (stop.reverse) expect(stop.line).toBeNull()
      const first = step.substrates[0]
      if (first) {
        const name = graph.metabolites.get(first.m)!.name.nb
        expect(stop.equation.split(' → ')[0]).toContain(name)
      }
    }
    const malate = walkStopOf(graph, pathway, 'malate-dehydrogenase')!
    expect(malate.reverse).toBe(true)
    const names = (ids: string[]) => ids.map((id) => graph.metabolites.get(id)!.name.nb)
    const [from, to] = names(['oxaloacetate', 'malate'])
    expect(malate.equation).toMatch(new RegExp(`^${from}.* → .*${to}`))
    expect(PRACTICE_UI.walkNoLineReverse).toMatch(/baklengs/)
  })
})

/* ---------- trinn 3 runde B: lagring ved «Svar» ---------- */

describe('trinn 3 runde B: forsøket lagres ved «Svar», og «Hadde den» gjør det om', () => {
  const calcium = item('regitem:calcium:area-pdh-tca')

  test('«Hadde den» etter lagring gir samme tilstand som ett forsøk med begrunnelse', () => {
    const saved = recordAnswers(emptyProgress(), { [calcium.id]: 1 }, now, {
      [calcium.id]: { justified: false },
    })
    expect(saved.cards[calcium.id]).toBeDefined()
    const upgraded = regradeTask(
      saved,
      calcium.id,
      undefined,
      'regitem',
      1,
      { justified: true },
      now,
    )
    const direct = recordAnswers(emptyProgress(), { [calcium.id]: 1 }, now, {
      [calcium.id]: { justified: true },
    })
    expect(upgraded.cards[calcium.id]).toEqual(direct.cards[calcium.id])
    // Ett forsøk, ikke to.
    expect(upgraded.results[calcium.id].history).toHaveLength(1)
    expect(regradeTask(saved, 'card:x', undefined, 'card', 1, {}, now)).toBe(saved)
  })

  test('«Hopp over» i «Hvorfor?»: økten kan gå videre', () => {
    let session = startSession({
      areaId: 'area-pdh-tca',
      step: 3,
      round: 'B',
      chunks: [{ keys: [calcium.id], names: 'enzymes' }],
      valueBefore: 0,
      seed: 1,
    })!
    session = checkItem(session, 1, {})
    expect(whyDone(session)).toBe(false)
    const skipped = skipWhy(session)
    expect(whyDone(skipped)).toBe(true)
    expect(advance(skipped).at).toBe(1)
    expect(whyDone(skipWhy(showWhy(session)))).toBe(true)
    const task = read('src/quiz/ui/RegTask.svelte')
    expect(task).toContain('PRACTICE_UI.whySkip')
    // Runde B uten valgte enzymer ber om ett trykk til.
    expect(task).toContain("round === 'B' && picked.length === 0 && !confirmEmpty")
  })
})

/* ---------- trinn 3: eksempelet stilles ikke samme dag ---------- */

describe('trinn 3: det løste eksempelet stilles ikke samme dag i runde B', () => {
  test('vist i dag: holdt utenfor runde B; vist i går: med igjen', () => {
    const stair = stairOfArea(stairs, 'area-pdh-tca')!
    const tasks = stair.steps[2].rounds.B!
    const example = exampleTask(catalog, tasks, null)!
    const today = markExampleShown(emptyProgress(), stair.area.id, 3, now)
    const sessionToday = buildStep3Round(stairs, catalog, today, stair.area.id, 'B', now, 1)!
    expect(sessionToday.intro).toBeNull()
    expect(sessionToday.items.map((i) => i.key)).not.toContain(example)
    const yesterday = new Date(now.getTime() - 24 * 3600 * 1000)
    const earlier = markExampleShown(emptyProgress(), stair.area.id, 3, yesterday)
    const later = buildStep3Round(stairs, catalog, earlier, stair.area.id, 'B', now, 1)!
    expect(later.items.map((i) => i.key)).toContain(example)
  })
})

/* ---------- trinn 3 runde B: kartet og klikkene ---------- */

describe('trinn 3 runde B: navnene står, og klikk utenfor oppgaven får sann tekst', () => {
  test('runde B tilpasses på nivået der enzymnavnene står', () => {
    const view = read('src/views/MapView.svelte')
    expect(view).toContain(
      "const names = session?.step === 3 && session.round === 'B' ? 'enzymes' : null",
    )
    expect(view).toContain('if (!canvas?.fitTheme(theme, names)) canvas?.fitContent()')
  })

  test('et trinn fra et annet område med innføring: fasiten derfra, ikke «ingen innføring»', () => {
    const glucagon = item('regitem:glucagon:area-gluconeogenesis')
    const index = catalog.index
    const borrowed = [...graph.reactions.values()].find(
      (reaction) =>
        reaction.regulation.some((entry) => entry.by === 'glucagon') &&
        index.ofReaction.get(reaction.id)?.id !== 'area-gluconeogenesis' &&
        !targetRows(glucagon).some((row) => row.reaction.id === reaction.id),
    )!
    expect(borrowed).toBeDefined()
    const found = regulationElsewhere(graph, index, 'glucagon', borrowed.id)!
    const effects = new Set(
      borrowed.regulation.filter((e) => e.by === 'glucagon').map((e) => e.effect),
    )
    expect(found.expected).toBe(effects.size === 1 ? [...effects][0] : null)
    expect(found.area).toBe(index.ofReaction.get(borrowed.id)?.name.nb ?? null)
    const checked = checkRoundB(glucagon, { [borrowed.id]: 'activates' }, (reaction) =>
      regulationElsewhere(graph, index, 'glucagon', reaction),
    )
    expect(checked.extras[0].elsewhere).toEqual(found)
    // Et trinn uten innføring for regulatoren: ingen påstand.
    const none = [...graph.reactions.values()].find(
      (reaction) => reaction.enzyme && !reaction.regulation.some((e) => e.by === 'glucagon'),
    )!
    expect(regulationElsewhere(graph, index, 'glucagon', none.id)).toBeNull()
    expect(PRACTICE_UI.extraElsewhere('Glykolysen', 'hemmes')).toMatch(
      /Teller verken for eller mot/,
    )
  })

  function renderB(key: string, answers: Record<string, 'activates' | 'inhibits'>): string {
    const stair = stairOfArea(stairs, 'area-gluconeogenesis')!
    let session: Session = startSession({
      areaId: stair.area.id,
      step: 3,
      round: 'B',
      chunks: [{ keys: [key], names: 'enzymes' }],
      valueBefore: 0,
      seed: 1,
    })!
    session = checkItem(session, 0, answers)
    practice.start(session)
    try {
      return render(RegTask, {
        props: {
          graph,
          stairs,
          theme: themePathways(graph, catalog, stair.area, null),
          drawn: () => true,
          onround: () => {},
          onclose: () => {},
          onend: () => {},
        },
      }).body
    } finally {
      practice.end()
    }
  }

  test('PFK-2/FBPase-2: tilbakemeldingen sier hvilken av enzymets reaksjoner raden gjelder', () => {
    const glucagon = item('regitem:glucagon:area-gluconeogenesis')
    const shared = targetRows(glucagon).filter((row) => row.sublabel)
    const byEnzyme = new Map<string, number>()
    for (const row of shared) byEnzyme.set(row.enzyme.id, (byEnzyme.get(row.enzyme.id) ?? 0) + 1)
    expect([...byEnzyme.values()].some((count) => count > 1)).toBe(true)
    const body = renderB(glucagon.id, {})
    for (const row of shared) expect(body).toContain(row.sublabel!)
  })

  test('linjen viser fasiten fra det andre området for et klikk på et lånt trinn', () => {
    const glucagon = item('regitem:glucagon:area-gluconeogenesis')
    const found = regulationElsewhere(graph, catalog.index, 'glucagon', 'pfk1')!
    expect(found).not.toBeNull()
    const body = renderB(glucagon.id, { pfk1: 'inhibits' })
    const word = found.expected === 'inhibits' ? 'hemmes' : 'aktiveres'
    expect(body).toContain(PRACTICE_UI.extraElsewhere(found.area, word))
    expect(body).not.toContain(PRACTICE_UI.extraRow)
  })

  test('kartmerket for en feil rad viser valget og det riktige tegnet hver for seg', () => {
    const task = read('src/quiz/ui/RegTask.svelte')
    expect(task).toContain('`${given}→${SIGN_MARKS[result.row.expected]}`')
    expect(PRACTICE_UI.pinWrong('hemmes', 'aktiveres')).toBe(
      'riktig er «hemmes», du valgte «aktiveres»',
    )
  })
})

/* ---------- trinn 3: forbehold og kilde ---------- */

describe('trinn 3: forbehold fra innholdet og kilden for distraktorer', () => {
  test('notLecturedParts tar setningene med «Ikke fra forelesning», også over «s. 17»', () => {
    expect(
      notLecturedParts(
        'Avvik mellom lysbildene (s. 17). Ikke fra forelesning: at noe er satt til lever, se s. 17 og 18. Resten.',
      ),
    ).toEqual(['Ikke fra forelesning: at noe er satt til lever, se s. 17 og 18.'])
    expect(notLecturedParts(undefined)).toEqual([])
    expect(notLecturedParts('Bare et notat.')).toEqual([])
    expect(notLecturedParts('Ikke fra forelesning: uten punktum')).toEqual([
      'Ikke fra forelesning: uten punktum',
    ])
  })

  test('rader med forbehold i trinnets notat får dem; distraktorer får ingen kilde', () => {
    const glucagon = item('regitem:glucagon:area-glycolysis')
    const reserved = targetRows(glucagon).filter((row) => rowReservations(row).length > 0)
    expect(reserved.length).toBeGreaterThan(0)
    for (const row of reserved) {
      for (const part of rowReservations(row)) expect(part).toMatch(/^Ikke fra forelesning/)
    }
    const g6p = item('regitem:glucose-6-phosphate:area-glycolysis')
    const distractor = g6p.rows.find((row) => row.expected === 'none')!
    expect(rowReservations(distractor)).toEqual([])
    expect(rowSource(graph, distractor)).toBeNull()
    expect(rowSource(graph, targetRows(g6p)[0])).not.toBeNull()
    expect(checkRoundA(g6p, {}).rows.length).toBe(g6p.rows.length)
  })
})

/* ---------- navnekontrollen: romertall ---------- */

describe('forkortelser (d): romertall er et nummer i navnet', () => {
  test('kompleks I–IV regnes likt', () => {
    expect(isRomanNumeral('III')).toBe(true)
    expect(isRomanNumeral('IL')).toBe(false)
    const standard = standardOf(allNameTargets(graph))
    for (const id of ['complex-i-enzyme', 'complex-iii-enzyme', 'complex-iv-enzyme']) {
      const enzyme = graph.enzymes.get(id)!
      for (const alias of enzyme.name.aliases.filter((a) =>
        /^(kompleks|complex) [IVX]+$/.test(a),
      )) {
        expect(hasAbbreviatedPart(alias, enzyme.name, standard), alias).toBe(false)
        expect(fullNames(enzyme.name, standard), alias).toContain(alias)
      }
    }
    // En ekte forkortelse som del regnes fortsatt.
    const pdh = [...graph.enzymes.values()].find((e) => e.name.aliases.includes('PDH-komplekset'))!
    expect(hasAbbreviatedPart('PDH-komplekset', pdh.name, standard)).toBe(true)
  })
})

/* ---------- panelet, hodet og utsnittet ---------- */

describe('panelet, hodet på telefon og kartet etter økten', () => {
  test('«Start» før noe er gjort, «I dag:» med kolon', () => {
    expect(PRACTICE_UI.startStep(1, 'Kjenn igjen')).toBe('Start trinn 1: Kjenn igjen')
    expect(PRACTICE_UI.todayLabel).toBe('I dag:')
    expect(read('src/map/rail/PracticePanel.svelte')).toContain(
      "statuses[here - 1]?.state === 'none'",
    )
  })

  test('hodet på telefon er kort, så oppgaven får plassen', () => {
    expect(PRACTICE_UI.whereShort(3, 'A')).toBe('Trinn 3 · A')
    expect(PRACTICE_UI.whereShort(1, null)).toBe('Trinn 1')
    expect(read('src/quiz/ui/TaskBar.svelte')).toMatch(/<span class="short">\s*\{whereShort\}/)
    expect(read('src/quiz/ui/RegTask.svelte')).toContain('{whereShort}')
  })

  test('× gir kartutsnittet fra før økten tilbake', () => {
    const view = read('src/views/MapView.svelte')
    expect(view).toContain('if (!practice.session) viewBeforePractice = canvas?.viewNow() ?? null')
    expect(view).toContain('canvas?.restoreView(view)')
  })
})
