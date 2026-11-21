// Øvingen i kartet, etappe Ø5 (SPEC.md §2.4, §2.0, §2.6, §2.7, §5.2): trinn 3 «Forstå» med
// rundene A (ringer), B (uten ringer) og C (kortene), løst eksempel, obligatorisk «Hvorfor?»,
// ordlyden for `induction`/`repression`, `contested` med notat og «tillegg», koblingen
// nedover og panelet «Øv».
import { readFileSync } from 'node:fs'
import { render } from 'svelte/server'
import { describe, expect, test } from 'vitest'
import PracticePanel from '../src/map/rail/PracticePanel.svelte'
import { pathwaySteps } from '../src/model/graph'
import { loadGraph } from '../src/model/load'
import type { Regulation } from '../src/model/schema'
import type { Card } from '../src/quiz/cards'
import { loadCatalog } from '../src/quiz/catalog'
import { maskKey } from '../src/quiz/mask'
import { recipeMask } from '../src/quiz/maskIndex'
import { practice } from '../src/quiz/practice.svelte'
import { themePathways } from '../src/quiz/practiceContext'
import {
  buildStep3Round,
  exampleShownOn,
  exampleTask,
  MAP_STEPS,
  offeredStep3Round,
  stairOfArea,
  unseenCards,
} from '../src/quiz/practiceStart'
import { PRACTICE_UI, roundNamesOf, STEP3_ROUND_NAMES } from '../src/quiz/practiceText'
import {
  dayKey,
  emptyProgress,
  markExampleShown,
  markRoundReached,
  type Progress,
  recordAnswers,
} from '../src/quiz/progress'
import { ProgressSession } from '../src/quiz/progressSession'
import type { KeyValueStorage } from '../src/quiz/progressStorage'
import {
  AMOUNT_WORDS,
  amountNotes,
  checkRoundA,
  checkRoundB,
  clickedReaction,
  conditionHeadline,
  enzymeChoices,
  expectedText,
  inTheme,
  MAX_PULLED,
  notLectured,
  pullKeysForRows,
  regItemOf,
  restingRegulatorCards,
  ringsOf,
  scoresOf,
  STEP3_CARD_KINDS,
  step3CardRank,
  step3CardView,
  targetRows,
  whyRow,
} from '../src/quiz/regTask'
import type { RegulationItem, RegulationRow } from '../src/quiz/regulation'
import { gradeOf } from '../src/quiz/review'
import { createFsrsScheduler } from '../src/quiz/scheduler'
import {
  advance,
  checkItem,
  countsInRound,
  currentItem,
  planRegRound,
  rateWhy,
  roundTally,
  type Session,
  showWhy,
  skipIntro,
  startSession,
  WHY_GRADES,
  whyDone,
} from '../src/quiz/session'
import { buildStairs, SESSION_TASKS, STEP_ROUNDS } from '../src/quiz/stair'
import RegTask from '../src/quiz/ui/RegTask.svelte'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

const graph = loadGraph().graph
const catalog = loadCatalog()
const stairs = buildStairs(graph, catalog, null)
const glycolysis = stairOfArea(stairs, 'area-glycolysis')!
const tca = stairOfArea(stairs, 'area-pdh-tca')!
const now = new Date(2026, 10, 20, 12)
const scheduler = createFsrsScheduler()
const cardsById = new Map(catalog.cards.map((card) => [card.id, card]))

function item(key: string): RegulationItem {
  const found = regItemOf(catalog, key, null)
  if (!found) throw new Error(`Fant ikke ${key}`)
  return found
}

function memoryStorage(): KeyValueStorage {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

/** En rad laget for testen: bare feltene logikken leser. */
function fakeRow(over: Partial<RegulationRow> & { id: string }): RegulationRow {
  const reaction = { ...graph.reactions.get('pfk1')!, id: over.id }
  return {
    key: `reg:x:${over.id}`,
    reaction,
    enzyme: graph.enzymes.get(graph.reactions.get('pfk1')!.enzyme!)!,
    label: over.id,
    expected: 'inhibits',
    tissues: [],
    entries: [],
    week: 13,
    ...over,
  } as RegulationRow
}

function entry(mechanism: Regulation['mechanism'], effect: Regulation['effect']): Regulation {
  return { by: 'x', effect, mechanism, note: 'notat' }
}

/* ---------- trinnet og rundene ---------- */

describe('trinn 3 i kartet: rundene (SPEC 2.4, 2.6)', () => {
  test('trinn 3 kan øves i kartet, og A teller ikke mens B og C teller', () => {
    expect(MAP_STEPS).toEqual([1, 2, 3, 4])
    expect(STEP_ROUNDS[3]).toEqual(['A', 'B', 'C'])
    expect(countsInRound(3, 'A')).toBe(false)
    expect(countsInRound(3, 'B')).toBe(true)
    expect(countsInRound(3, 'C')).toBe(true)
    expect(STEP3_ROUND_NAMES).toEqual({ A: 'Med ringer', B: 'Uten ringer', C: 'Kort' })
    expect(roundNamesOf(3)).toBe(STEP3_ROUND_NAMES)
  })

  test('runde A og B er «Hva skjer når» (regitem), runde C er kortene om regulering og egenskaper', () => {
    for (const stair of [glycolysis, tca]) {
      const step = stair.steps[2]
      expect(step.rounds.A!.length).toBeGreaterThan(0)
      expect(step.rounds.A!.every((task) => task.key.startsWith('regitem:'))).toBe(true)
      expect(step.rounds.B).toEqual(step.rounds.A)
      for (const task of step.rounds.C!) {
        const card = cardsById.get(task.key)!
        expect(STEP3_CARD_KINDS).toContain(card.kind)
      }
    }
  })

  test('rekkefølgen: regulatorer som virker på et hastighetsbegrensende eller forpliktende trinn, først', () => {
    const keys = glycolysis.steps[2].rounds.A!.map((task) => task.key)
    const steering = (key: string) =>
      targetRows(item(key)).some(
        (row) =>
          row.reaction.flags.includes('rate-limiting') || row.reaction.flags.includes('committed'),
      )
    const first = keys.findIndex((key) => !steering(key))
    if (first >= 0) expect(keys.slice(first).some(steering)).toBe(false)
  })

  test('runde C: korttypene i fast rekkefølge (reguleringen først)', () => {
    expect(step3CardRank('card:regulators:pfk1')).toBeLessThan(
      step3CardRank('card:rate-limiting:glycolysis'),
    )
    expect(step3CardRank('card:cofactors:gapdh-enzyme')).toBeLessThan(
      step3CardRank('card:vitamin:nad'),
    )
  })
})

/* ---------- ringene og rettingen ---------- */

describe('runde A: ringer ved enzymene (SPEC 2.4)', () => {
  test('ringene nummereres i radenes rekkefølge, og et enzym som ikke er tegnet, har ingen ring', () => {
    const atp = item('regitem:atp:area-glycolysis')
    const hidden = atp.rows[0].reaction.id
    const rings = ringsOf(atp, (id) => id !== hidden)
    expect(rings[0].number).toBeNull()
    expect(rings.slice(1).map((ring) => ring.number)).toEqual(rings.slice(1).map((_, i) => i + 1))
    expect(ringsOf(atp, () => true).map((ring) => ring.number)).toEqual(
      atp.rows.map((_, i) => i + 1),
    )
  })

  test('alle radene rettes, også distraktorene (påvirkes ikke)', () => {
    const g6p = item('regitem:glucose-6-phosphate:area-glycolysis')
    const none = g6p.rows.filter((row) => row.expected === 'none')
    expect(none.length).toBeGreaterThan(0)
    const right = Object.fromEntries(g6p.rows.map((row) => [row.reaction.id, row.expected]))
    expect(checkRoundA(g6p, right).score).toBe(1)
    const wrong = { ...right, [none[0].reaction.id]: 'inhibits' as const }
    const checked = checkRoundA(g6p, wrong)
    expect(checked.score).toBeCloseTo((g6p.rows.length - 1) / g6p.rows.length)
    expect(checked.rows.find((r) => r.row === none[0])!.ok).toBe(false)
  })

  test('contested: «påvirkes ikke» godtas (runde A), og raden er merket godtatt', () => {
    const adp = item('regitem:adp:area-glycolysis')
    const row = adp.rows.find((candidate) => candidate.contested)!
    expect(row).toBeDefined()
    const checked = checkRoundA(adp, { [row.reaction.id]: 'none' })
    const result = checked.rows.find((r) => r.row === row)!
    expect(result.ok).toBe(true)
    expect(result.accepted).toBe(true)
    expect(checkRoundA(adp, { [row.reaction.id]: row.expected }).rows[0].accepted).toBe(false)
  })
})

describe('runde B: uten ringer (SPEC 2.4)', () => {
  const calcium = item('regitem:calcium:area-pdh-tca')

  test('fasiten er radene med fasit: riktig tegn ✓, ikke funnet ✗, feil tegn ✗', () => {
    const [a, b, c] = targetRows(calcium)
    const checked = checkRoundB(calcium, {
      [a.reaction.id]: a.expected,
      [b.reaction.id]: a.expected === 'activates' ? 'inhibits' : 'activates',
    })
    expect(checked.rows.map((r) => r.ok)).toEqual([true, false, false])
    expect(checked.rows[2].given).toBeNull()
    expect(checked.rows[1].given).not.toBeNull()
    expect(checked.score).toBeCloseTo(1 / 3)
    expect(c).toBeDefined()
  })

  test('et klikk uten fasit teller verken for eller mot, også en distraktor', () => {
    const g6p = item('regitem:glucose-6-phosphate:area-glycolysis')
    const target = targetRows(g6p)[0]
    const distractor = g6p.rows.find((row) => row.expected === 'none')!
    const clicks = {
      [target.reaction.id]: target.expected,
      [distractor.reaction.id]: 'inhibits' as const,
      enolase: 'activates' as const,
    }
    const checked = checkRoundB(g6p, clicks)
    expect(checked.rows).toHaveLength(targetRows(g6p).length)
    expect(checked.score).toBe(1)
    expect(checked.extras.map((extra) => extra.reaction).sort()).toEqual(
      [distractor.reaction.id, 'enolase'].sort(),
    )
  })

  test('contested: «ikke klikket» godtas, og notatet står (Ikke fra forelesning)', () => {
    const nadh = item('regitem:nadh:area-pdh-tca')
    const row = nadh.rows.find((candidate) => candidate.contested)!
    expect(row.reaction.id).toBe('isocitrate-dehydrogenase')
    const others = Object.fromEntries(
      targetRows(nadh)
        .filter((candidate) => candidate !== row)
        .map((candidate) => [candidate.reaction.id, candidate.expected]),
    )
    const checked = checkRoundB(nadh, others)
    const result = checked.rows.find((r) => r.row === row)!
    expect(result.ok).toBe(true)
    expect(result.accepted).toBe(true)
    expect(checked.score).toBe(1)
    expect(notLectured(row)).toBe(true)
    expect(row.contested).toMatch(/^Ikke fra forelesning/)
  })

  test('det som lagres: radene (reg:) og oppgaven (regitem:) med andelen riktige rader', () => {
    const [a] = targetRows(calcium)
    const checked = checkRoundB(calcium, { [a.reaction.id]: a.expected })
    const scores = scoresOf(calcium, checked)
    expect(scores[calcium.id]).toBeCloseTo(1 / 3)
    expect(scores[a.key]).toBe(1)
    expect(Object.keys(scores).filter((key) => key.startsWith('reg:'))).toHaveLength(3)
  })

  test('karakteren (SPEC 5.2): alt riktig + «Hadde den» = good, alt riktig ellers = hard, feil = again', () => {
    expect(gradeOf('regitem', 1, { justified: true })).toBe('good')
    expect(gradeOf('regitem', 1, { justified: false })).toBe('hard')
    expect(gradeOf('regitem', 2 / 3, { justified: true })).toBe('again')
    const graded = (justified: boolean) =>
      recordAnswers(emptyProgress(), { [calcium.id]: 1 }, now, { [calcium.id]: { justified } })
        .cards[calcium.id].due
    // Uten begrunnelsen (hard) kommer oppgaven igjen tidligere enn med (good).
    expect(new Date(graded(false)).getTime()).toBeLessThan(new Date(graded(true)).getTime())
  })

  test('et klikk på kartet: pilen, eller enzymnavnet ved pilen; et stoff er ikke et enzym', () => {
    const theme = themePathways(graph, catalog, tca.area, null)
    expect(clickedReaction(graph, theme, { kind: 'reaction', id: 'citrate-synthase' })).toBe(
      'citrate-synthase',
    )
    const enzyme = graph.reactions.get('citrate-synthase')!.enzyme!
    expect(
      clickedReaction(graph, theme, { kind: 'enzyme', id: enzyme, reaction: 'citrate-synthase' }),
    ).toBe('citrate-synthase')
    expect(clickedReaction(graph, theme, { kind: 'enzyme', id: enzyme })).toBe('citrate-synthase')
    expect(clickedReaction(graph, theme, { kind: 'metabolite', id: 'citrate' })).toBeNull()
    expect(inTheme(graph, theme, 'citrate-synthase')).toBe(true)
    expect(inTheme(graph, theme, 'pfk1')).toBe(false)
  })

  test('listen over enzymene i temaet (telefon): ett valg per trinn, trinnet under når enzymet har flere', () => {
    const area = stairOfArea(stairs, 'area-gluconeogenesis')!.area
    const choices = enzymeChoices(graph, themePathways(graph, catalog, area, null))
    const reactions = choices.map((choice) => choice.reaction)
    expect(new Set(reactions).size).toBe(reactions.length)
    for (const choice of choices) {
      const shared = choices.filter((other) => other.enzyme === choice.enzyme).length > 1
      expect(choice.sublabel !== undefined).toBe(shared)
    }
    expect(choices.some((choice) => choice.sublabel)).toBe(true)
  })
})

/* ---------- «Hvorfor?» og ordlyden ---------- */

describe('«Hvorfor?» (SPEC 2.4)', () => {
  test('raden på et hastighetsbegrensende eller forpliktende trinn, ellers første rad med fasit', () => {
    expect(whyRow(item('regitem:glucagon:area-glycolysis'))!.reaction.id).toBe('pfk1')
    expect(whyRow(item('regitem:citrate:area-pdh-tca'))!.reaction.id).toBe('citrate-synthase')
    // Første rad med fasit når ingen er styrende (distraktorene hoppes over)
    const alanine = item('regitem:alanine:area-glycolysis')
    expect(whyRow(alanine)).toBe(targetRows(alanine)[0])
  })

  test('en rad der kildene er uenige, spørres det ikke om når oppgaven har andre', () => {
    const nadh = item('regitem:nadh:area-pdh-tca')
    const row = whyRow(nadh)!
    expect(row.contested).toBeUndefined()
    // Bare omstridte rader: da spørres det likevel om den første.
    const adp = item('regitem:adp:area-glycolysis')
    expect(whyRow(adp)!.contested).toBeDefined()
  })

  test('«Hvorfor?» er obligatorisk: økten går ikke videre før begrunnelsen er vurdert', () => {
    let session = startSession({
      areaId: 'area-pdh-tca',
      step: 3,
      round: 'B',
      chunks: [
        { keys: ['regitem:calcium:area-pdh-tca', 'regitem:atp:area-pdh-tca'], names: 'enzymes' },
      ],
      valueBefore: 0,
      seed: 1,
    })!
    session = checkItem(session, 1, {})
    expect(session.phase).toMatchObject({ kind: 'checked', why: 'ask', score: 1 })
    expect(advance(session)).toBe(session)
    session = showWhy(session)
    expect(advance(session)).toBe(session)
    expect(rateWhy(checkItem(session, 1, {}), 'had')).toBeDefined()
    session = rateWhy(session, 'partly')
    expect(whyDone(session)).toBe(true)
    session = advance(session)
    expect(currentItem(session)!.key).toBe('regitem:atp:area-pdh-tca')
    expect(WHY_GRADES).toEqual(['missed', 'partly', 'had'])
  })

  test('feil kommer igjen sist i økten, og gjentakelsen teller ikke i oppsummeringen', () => {
    let session = startSession({
      areaId: 'area-pdh-tca',
      step: 3,
      round: 'B',
      chunks: [{ keys: ['regitem:calcium:area-pdh-tca'], names: 'enzymes' }],
      valueBefore: 0,
      seed: 1,
    })!
    session = advance(rateWhy(showWhy(checkItem(session, 0.5, {})), 'missed'))
    expect(currentItem(session)).toEqual({ key: 'regitem:calcium:area-pdh-tca', repeat: true })
    session = advance(rateWhy(showWhy(checkItem(session, 1, {})), 'had'))
    expect(roundTally(session)).toEqual({ correct: 0, total: 1 })
  })
})

describe('ordlyd (SPEC 2.4): induction/repression, vev og isoform', () => {
  test('mekanismen velger tillegget, ikke virkningen', () => {
    expect(AMOUNT_WORDS).toEqual({
      induction: 'mengden enzym øker',
      repression: 'mengden enzym synker',
    })
    expect(
      expectedText(
        fakeRow({ id: 'a', expected: 'activates', entries: [entry('induction', 'activates')] }),
      ),
    ).toBe('aktiveres (mengden enzym øker)')
    expect(
      expectedText(
        fakeRow({ id: 'b', expected: 'inhibits', entries: [entry('repression', 'inhibits')] }),
      ),
    ).toBe('hemmes (mengden enzym synker)')
    expect(
      expectedText(
        fakeRow({ id: 'c', expected: 'inhibits', entries: [entry('allosteric', 'inhibits')] }),
      ),
    ).toBe('hemmes')
    expect(
      amountNotes(
        fakeRow({
          id: 'd',
          entries: [entry('covalent', 'activates'), entry('induction', 'activates')],
        }),
      ),
    ).toEqual(['mengden enzym øker'])
  })

  test('innholdet: glukagon på heksokinase i glykolysen er «hemmes (mengden enzym synker)»', () => {
    const glucagon = item('regitem:glucagon:area-glycolysis')
    const hexokinase = glucagon.rows.find((row) => row.reaction.id === 'hexokinase')!
    expect(hexokinase.entries.some((e) => e.mechanism === 'repression')).toBe(true)
    expect(expectedText(hexokinase)).toBe('hemmes (mengden enzym synker)')
    expect(hexokinase.contested).toBeUndefined()
    const insulin = item('regitem:insulin:area-glycolysis')
    expect(expectedText(insulin.rows.find((row) => row.reaction.id === 'hexokinase')!)).toBe(
      'aktiveres (mengden enzym øker)',
    )
  })

  test('betingelsen: ordlyden fra områdefilen, forholdet, nivået eller «Signal: …»', () => {
    expect(conditionHeadline(item('regitem:atp:area-glycolysis'))).toBe('Høyt forhold ATP/ADP')
    expect(conditionHeadline(item('regitem:citrate:area-glycolysis'))).toBe(
      'Høy konsentrasjon av sitrat',
    )
    expect(conditionHeadline(item('regitem:glucagon:area-glycolysis'))).toBe('Signal: glukagon')
    const pka = regItemOf(catalog, 'regitem:protein-kinase-a:area-lipids', null)
    if (pka?.text) expect(conditionHeadline(pka)).toBe(`A${pka.text.slice(1)}`)
  })
})

/* ---------- koblingen nedover ---------- */

describe('koblingen nedover (SPEC 2.7)', () => {
  test('en rad med feil henter frem reguleringskortet for trinnet, høyst to, ikke de godtatte', () => {
    const nadh = item('regitem:nadh:area-pdh-tca')
    const checked = checkRoundB(nadh, {})
    const keys = pullKeysForRows(checked, (key) => stairs.tasks.has(key))
    expect(keys.length).toBeLessThanOrEqual(MAX_PULLED)
    expect(keys.length).toBe(2)
    expect(keys.every((key) => key.startsWith('card:regulators:'))).toBe(true)
    // IDH er godtatt (contested, ikke klikket) og hentes ikke frem
    expect(keys).not.toContain('card:regulators:isocitrate-dehydrogenase')
    expect(pullKeysForRows(checked, () => false)).toEqual([])
  })

  test('bare oppgaver som er møtt før, settes forfalt; resten anbefales', () => {
    const session = new ProgressSession(memoryStorage())
    session.load()
    const met = scheduler.grade(undefined, 'good', now)
    session.card('card:regulators:pyruvate-dehydrogenase', () => met, 1, now)
    const pulled = session.pullForward(
      ['card:regulators:pyruvate-dehydrogenase', 'card:regulators:citrate-synthase'],
      now,
    )
    expect(pulled).toEqual(['card:regulators:pyruvate-dehydrogenase'])
  })
})

/* ---------- økten: løst eksempel, planen og runden som tilbys ---------- */

describe('løst eksempel og planen (SPEC 2.4, 2.0)', () => {
  test('første gang: én oppgave vises løst før runden, og stilles ikke i samme runde', () => {
    const session = buildStep3Round(
      stairs,
      catalog,
      emptyProgress(),
      'area-glycolysis',
      'A',
      now,
      1,
    )!
    expect(session.intro?.kind).toBe('example')
    const key = session.intro?.kind === 'example' ? session.intro.key : ''
    expect(key).toBe(exampleTask(catalog, glycolysis.steps[2].rounds.A!, null))
    expect(session.items.map((entry) => entry.key)).not.toContain(key)
    expect(session.items.length).toBeLessThanOrEqual(SESSION_TASKS)
    // Eksempelet viser et vanlig svar: ADP på PFK-1 er omstridt og hoppes over.
    expect(key).not.toBe('regitem:adp:area-glycolysis')
    expect(targetRows(item(key)).some((row) => row.contested === undefined)).toBe(true)
    expect(skipIntro(session).intro).toBeNull()
  })

  test('når eksempelet er vist (stairs[tema].example), kommer det ikke igjen', () => {
    const progress = markExampleShown(emptyProgress(), 'area-glycolysis', 3, now)
    expect(exampleShownOn(progress, 'area-glycolysis', 3)).toBe(dayKey(now))
    const session = buildStep3Round(stairs, catalog, progress, 'area-glycolysis', 'B', now, 1)!
    expect(session.intro).toBeNull()
    expect(session.round).toBe('B')
    expect(session.items[0].key).toBe(glycolysis.steps[2].rounds.B![0].key)
  })

  test('eksempelet lagres som dag i stairs[tema].example, uten resultat og uten forfall', () => {
    const session = new ProgressSession(memoryStorage())
    session.load()
    session.markExample('area-pdh-tca', 3, now)
    expect(session.progress.stairs['area-pdh-tca'].example).toEqual({ '3': dayKey(now) })
    expect(session.progress.results).toEqual({})
    expect(session.progress.cards).toEqual({})
  })

  test('runde A og B: forfalte først, så nye, inntil SESSION_TASKS', () => {
    const step = glycolysis.steps[2]
    const due = step.rounds.B![5].key
    const states = {
      [due]: {
        ...scheduler.grade(undefined, 'good', now),
        due: new Date(2026, 0, 1).toISOString(),
      },
    }
    const keys = planRegRound(step, 'B', { results: {}, states }, now, 1)
    expect(keys[0]).toBe(due)
    expect(keys.length).toBeLessThanOrEqual(SESSION_TASKS)
  })

  test('runde C: bare kortene i trinn 3, forfalte først og nye inntil dagens grense', () => {
    const progress = markExampleShown(emptyProgress(), 'area-pdh-tca', 3, now)
    const session = buildStep3Round(stairs, catalog, progress, 'area-pdh-tca', 'C', now, 1)!
    expect(session.round).toBe('C')
    expect(session.items.length).toBe(progress.settings.newPerDay)
    for (const entry of session.items)
      expect(STEP3_CARD_KINDS).toContain(cardsById.get(entry.key)!.kind)
    const extra = buildStep3Round(stairs, catalog, progress, 'area-pdh-tca', 'C', now, 1, {
      extraNew: 3,
    })!
    expect(extra.items).toHaveLength(3)
    expect(unseenCards(tca, progress, 3)).toBe(tca.steps[2].rounds.C!.length)
  })

  test('søskenregelen (SPEC 5.2): et reguleringskort hviler den dagen trinnet var med i en regitem-oppgave', () => {
    const calcium = item('regitem:calcium:area-pdh-tca')
    const resting = restingRegulatorCards([calcium], (key) => key === calcium.id)
    expect([...resting].sort()).toEqual(
      targetRows(calcium)
        .map((row) => `card:regulators:${row.reaction.id}`)
        .sort(),
    )
    let progress: Progress = markExampleShown(emptyProgress(), 'area-pdh-tca', 3, now)
    progress = recordAnswers(progress, { [calcium.id]: 1 }, now, {
      [calcium.id]: { justified: true },
    })
    const session = buildStep3Round(stairs, catalog, progress, 'area-pdh-tca', 'C', now, 1, {
      extraNew: 40,
    })!
    const keys = session.items.map((entry) => entry.key)
    expect(keys).not.toContain('card:regulators:pyruvate-dehydrogenase')
    expect(keys).toContain('card:rate-limiting:tca-cycle')
    // Dagen etter hviler det ikke lenger.
    const tomorrow = new Date(2026, 10, 21, 12)
    const next = buildStep3Round(stairs, catalog, progress, 'area-pdh-tca', 'C', tomorrow, 1, {
      extraNew: 40,
    })!
    expect(next.items.map((entry) => entry.key)).toContain('card:regulators:pyruvate-dehydrogenase')
  })

  test('runden som tilbys: A til den er fullført, så B; etter B den tellende runden som har noe å gjøre', () => {
    let progress = emptyProgress()
    expect(offeredStep3Round(tca, progress, now)).toBe('A')
    progress = markRoundReached(progress, 'area-pdh-tca', 3, 'B')
    expect(offeredStep3Round(tca, progress, now)).toBe('B')
    progress = markRoundReached(progress, 'area-pdh-tca', 3, 'C')
    // Ingen oppgave i B er tatt: B først.
    expect(offeredStep3Round(tca, progress, now)).toBe('B')
    const later = new Date(2026, 10, 30, 12)
    const states = Object.fromEntries(
      tca.steps[2].rounds.B!.map((task) => [task.key, scheduler.grade(undefined, 'good', later)]),
    )
    expect(offeredStep3Round(tca, { ...progress, cards: states }, later)).toBe('C')
  })
})

/* ---------- runde C på kartet ---------- */

describe('runde C: hva kartet viser og avslører (tabellen i SPEC 2.4)', () => {
  const everywhere = () => true
  const card = (id: string): Card => cardsById.get(id)!

  test('regulators: enzymet markert, reguleringen og regulatornavnene avsløres', () => {
    const view = step3CardView(graph, card('card:regulators:pfk1'), everywhere)
    expect(view.mark).toEqual({ kind: 'reaction', id: 'pfk1' })
    expect(view.asked).toEqual([])
    expect(view.reveal).toContain(maskKey('regulation', 'pfk1'))
    for (const by of graph.reactions.get('pfk1')!.regulation.map((e) => e.by)) {
      expect(view.reveal).toContain(maskKey('metabolites', by))
    }
  })

  test('rate-limiting og irreversible: veien markert, merkene og fargen avsløres for trinnene', () => {
    const rate = step3CardView(graph, card('card:rate-limiting:glycolysis'), everywhere)
    expect(rate.mark).toEqual({ kind: 'pathway', id: 'glycolysis' })
    const steps = pathwaySteps(graph, 'glycolysis').map((step) => step.reaction.id)
    expect(rate.reveal).toEqual([...new Set(steps)].map((id) => maskKey('rate-limiting', id)))
    const irreversible = step3CardView(graph, card('card:irreversible:glycolysis'), everywhere)
    expect(irreversible.reveal.every((key) => key.startsWith('irreversible:'))).toBe(true)
    expect(irreversible.reveal).toHaveLength(rate.reveal.length)
  })

  test('cofactors og vitamin: trinnet markert, kofaktorbuen skjult til «Vis svar»', () => {
    for (const id of ['card:cofactors:gapdh-enzyme', 'card:vitamin:nad']) {
      const view = step3CardView(graph, card(id), everywhere)
      expect(view.mark).toEqual({ kind: 'reaction', id: 'gapdh' })
      expect(view.asked).toEqual([maskKey('cofactors', 'gapdh')])
      expect(view.reveal).toEqual([maskKey('cofactors', 'gapdh')])
    }
  })

  test('phosphorylation: veien markert, ingenting å avsløre; ikke tegnet: «ikke tegnet på kartet»', () => {
    const view = step3CardView(graph, card('card:phosphorylation:glycolysis'), everywhere)
    expect(view.mark).toEqual({ kind: 'pathway', id: 'glycolysis' })
    expect(view.reveal).toEqual([])
    const off = step3CardView(graph, card('card:regulators:pfk1'), () => false)
    expect(off.onMap).toBe(false)
    expect(off.mark).toBeNull()
  })

  test('masken: kofaktorbuen på kortets trinn er skjult, navnene står (stage-3 med asked)', () => {
    const theme = themePathways(graph, catalog, glycolysis.area, null)
    const mask = recipeMask(graph, 'stage-3', theme, { asked: [maskKey('cofactors', 'gapdh')] })
    expect(mask.hides('cofactors', 'gapdh')).toBe(true)
    expect(mask.hides('cofactors', 'phosphoglycerate-kinase')).toBe(false)
    expect(mask.hides('regulation', 'pfk1')).toBe(true)
    expect(mask.hides('enzymes', graph.reactions.get('pfk1')!.enzyme!)).toBe(false)
    // Koenzymene ved delenzymene i et kompleks følger kofaktorbuen (MapComplex).
    expect(read('src/map/MapCanvas.svelte')).toContain(
      "cofactorsHidden={app.isHidden('cofactors', view.reaction.id)}",
    )
  })
})

/* ---------- grensesnittet ---------- */

describe('oppgavelinjen i trinn 3 (RegTask)', () => {
  function renderWith(session: Session) {
    practice.start(session)
    try {
      return render(RegTask, {
        props: {
          graph,
          stairs,
          theme: themePathways(graph, catalog, tca.area, null),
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

  test('runde A: betingelsen, ringene og de tre valgene', () => {
    const session = startSession({
      areaId: 'area-pdh-tca',
      step: 3,
      round: 'A',
      chunks: [{ keys: ['regitem:atp:area-pdh-tca'], names: 'enzymes' }],
      valueBefore: 0,
      seed: 1,
    })!
    const body = renderWith(session)
    expect(body).toContain('Høyt forhold ATP/ADP. Hva skjer med enzymene?')
    expect(body).toContain('påvirkes ikke')
    expect(body).toMatch(/class="rows ringrows/)
    expect(body).toContain(PRACTICE_UI.ringHint)
  })

  test('rettet runde B med en omstridt rad: notatet med merket «tillegg», og «Hvorfor?»', () => {
    let session = startSession({
      areaId: 'area-pdh-tca',
      step: 3,
      round: 'B',
      chunks: [{ keys: ['regitem:nadh:area-pdh-tca'], names: 'enzymes' }],
      valueBefore: 0,
      seed: 1,
    })!
    session = checkItem(session, 0, {})
    const body = renderWith(session)
    expect(body).toContain(`>${PRACTICE_UI.addition}</span>`)
    expect(body).toContain('Ikke fra forelesning')
    expect(body).toContain(PRACTICE_UI.acceptedNotLectured)
    expect(body).toContain('Hvorfor virker NADH slik på')
    expect(body).toContain(PRACTICE_UI.whyThink)
    expect(body).toContain(PRACTICE_UI.notFound)
  })

  test('rettet runde B for glukagon i glykolysen: «hemmes (mengden enzym synker)», og forbeholdet fra innholdet med «tillegg»', () => {
    let session = startSession({
      areaId: 'area-glycolysis',
      step: 3,
      round: 'B',
      chunks: [{ keys: ['regitem:glucagon:area-glycolysis'], names: 'enzymes' }],
      valueBefore: 0,
      seed: 1,
    })!
    session = rateWhy(showWhy(checkItem(session, 0, {})), 'missed')
    const body = renderWith(session)
    expect(body).toContain('hemmes (mengden enzym synker)')
    // Raden står ikke i `contested`, men trinnets eget notat sier at mekanismen og vevet ikke
    // er fra forelesningen. Det står nå i forklaringen med merket «tillegg» (CLAUDE.md).
    expect(body).toContain(`>${PRACTICE_UI.addition}</span>`)
    expect(body).toContain('Ikke fra forelesning')
    expect(body).toContain(PRACTICE_UI.footRegWrong)
  })

  test('løst eksempel: forklaringene står åpne, og det vurderes ikke', () => {
    const session = startSession({
      areaId: 'area-pdh-tca',
      step: 3,
      round: 'A',
      chunks: [{ keys: [], names: 'enzymes' }],
      valueBefore: 0,
      seed: 1,
      intro: { kind: 'example', key: 'regitem:citrate:area-pdh-tca' },
      allowEmpty: true,
    })!
    const body = renderWith(session)
    expect(body).toContain(PRACTICE_UI.exampleLead)
    expect(body).toContain(PRACTICE_UI.exampleStart('A'))
    expect(body).toContain(PRACTICE_UI.exampleWhyLead)
    expect(body).not.toContain(PRACTICE_UI.whyGrades.had)
    expect(body).not.toContain('✗')
  })
})

describe('panelet «Øv» og koblingene (SPEC 3.1, 2.0)', () => {
  test('trinn 3 er en knapp med runde, rundene står, og trinn 4 startes i kartet (Ø6)', () => {
    const starts: unknown[][] = []
    const { body } = render(PracticePanel, {
      props: {
        stairs,
        progress: emptyProgress(),
        areaId: 'area-pdh-tca',
        due: 0,
        paused: false,
        onpick: () => {},
        onstart: (...args: unknown[]) => void starts.push(args),
        onresume: () => {},
      },
    })
    expect(body).toMatch(/aria-label="Trinn 3 Forstå[^"]*\. Start runde A\."/)
    expect(body).toContain(`aria-label="${PRACTICE_UI.roundsHeading3}"`)
    expect(body).toContain('Uten ringer (teller)')
    expect(body).toContain('Kort (teller)')
    expect(body).not.toContain('href="#/ov/regulering"')
    expect(body).not.toContain('href="#/ov/forklar"')
    expect(body).toMatch(/aria-label="Trinn 4 Eksamen[^"]*\. Start\."/)
  })

  test('MapView: trinn 3 bygges med buildStep3Round, A og B i RegTask, C i CardTask', () => {
    const view = read('src/views/MapView.svelte')
    expect(view).toContain('buildStep3Round(')
    expect(view).toContain('<RegTask')
    expect(view).toContain("practice.session?.step === 3 && practice.session.round !== 'C'")
    expect(view).toContain("void startPractice(session.areaId, 3, 'C', count)")
    expect(view).toContain('pins={taskShown && regTaskShown ? regPins : []}')
  })

  test('«Trinn 3 →» i oppsummeringen etter trinn 2 bare når trinnet nettopp passerte 60 %', () => {
    const recall = read('src/quiz/ui/RecallTask.svelte')
    expect(recall).toContain(
      'counting && session.valueBefore < READY_THRESHOLD && (status2?.value ?? 0) >= READY_THRESHOLD',
    )
    expect(recall).toContain('onstep?.(session.areaId, 3)')
    expect(read('src/views/MapView.svelte')).toContain(
      'onstep={(id, step) => void startPractice(id, step)}',
    )
  })

  test('runde A lagres ikke som resultat, bare i dagstelleren; runde B lagrer ved «Svar», «Hadde den» gjør om', () => {
    const task = read('src/quiz/ui/RegTask.svelte')
    expect(task).toContain('if (!counting && !entry.repeat) quizProgress.practice([item.id])')
    expect(task).toContain('if (counting) save(result, entry.repeat)')
    expect(task).toContain('[item.id]: { justified: false }')
    expect(task).toMatch(/value === 'had' && saved\?\.key === item\.id && saved\.score >= 1/)
    expect(task).toMatch(/quizProgress\.regrade\([\s\S]{0,160}\{ justified: true \}/)
  })
})
