// Øvingen i kartet, etappe Ø4 (SPEC.md §2.1, §2.2, §3.1, §5.2): trinn 1 «Kjenn igjen» med
// navnekortene i oppgavelinjen, «Første gang i temaet», og de åpne småfeilene fra Ø3
// (lenken «Kart», kladd per oppgave, forkortelse som del av et alias, runde A sitt zoomnivå
// og telefonlinjen).
import { readFileSync } from 'node:fs'
import { render } from 'svelte/server'
import { describe, expect, test } from 'vitest'
import PracticePanel from '../src/map/rail/PracticePanel.svelte'
import { pathwaySteps } from '../src/model/graph'
import { loadGraph } from '../src/model/load'
import { loadJourneys } from '../src/model/journey'
import type { Card } from '../src/quiz/cards'
import { cardSource, cardView, oneLinerOf, STEP1_CARD_KINDS } from '../src/quiz/cardTask'
import { loadCatalog } from '../src/quiz/catalog'
import { maskFor, maskKey } from '../src/quiz/mask'
import { recipeMask } from '../src/quiz/maskIndex'
import {
  checkName,
  fullNames,
  hasAbbreviatedPart,
  looksAbbreviated,
  looksAbbreviatedPart,
  nameParts,
  standardOf,
} from '../src/quiz/nameCheck'
import { practice } from '../src/quiz/practice.svelte'
import { allNameTargets, themePathways } from '../src/quiz/practiceContext'
import {
  buildCardRound,
  dueCards,
  isFirstVisit,
  journeyStageFor,
  MAP_STEPS,
  newRoomToday,
  stairOfArea,
  unseenCards,
  walkStops,
} from '../src/quiz/practiceStart'
import { PRACTICE_UI } from '../src/quiz/practiceText'
import { dayKey, emptyProgress, markStairDay, type Progress } from '../src/quiz/progress'
import { ProgressSession } from '../src/quiz/progressSession'
import type { KeyValueStorage } from '../src/quiz/progressStorage'
import { createFsrsScheduler, type SrsState } from '../src/quiz/scheduler'
import {
  beginWalk,
  CARD_GRADES,
  cardFamilyRank,
  chunkFinished,
  countsInRound,
  currentItem,
  planCards,
  position,
  rateCard,
  roundTally,
  type Session,
  showAnswer,
  skipIntro,
  startSession,
  walkTo,
} from '../src/quiz/session'
import { buildStairs, SESSION_TASKS } from '../src/quiz/stair'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

const graph = loadGraph().graph
const catalog = loadCatalog()
const stairs = buildStairs(graph, catalog, null)
const glycolysis = stairOfArea(stairs, 'area-glycolysis')!
const step1 = glycolysis.steps[0]
const now = new Date(2026, 10, 20, 12)
const cardsById = new Map(catalog.cards.map((card) => [card.id, card]))
const scheduler = createFsrsScheduler()
const everywhere = () => true

function stateFor(grade: 'again' | 'hard' | 'good', at = now): SrsState {
  return scheduler.grade(undefined, grade, at)
}

function withCards(cards: Record<string, SrsState>, base: Progress = emptyProgress()): Progress {
  return { ...base, cards: { ...base.cards, ...cards } }
}

function memoryStorage(): KeyValueStorage {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

/* ---------- økten i trinn 1 ---------- */

describe('trinn 1: kortene i økten (SPEC 2.2, 5.3)', () => {
  test('bare navnekortene er trinn 1, og trinn 1 kan øves i kartet', () => {
    expect(MAP_STEPS).toContain(1)
    expect(step1.tasks.length).toBeGreaterThan(0)
    for (const task of step1.tasks) {
      const card = cardsById.get(task.key)
      expect(card, task.key).toBeDefined()
      expect(STEP1_CARD_KINDS).toContain(card!.kind)
    }
  })

  test('nye kort: kjernen først, langs veien, «hvilket enzym» før «hvilket trinn»', () => {
    const { keys, waitingNew } = planCards(step1, { results: {}, states: {} }, now, 10)
    expect(keys).toHaveLength(10)
    expect(waitingNew).toBe(step1.tasks.length - 10)
    const tasks = keys.map((key) => step1.tasks.find((task) => task.key === key)!)
    // Kjernen først
    const firstRest = tasks.findIndex((task) => !task.core)
    if (firstRest >= 0) expect(tasks.slice(firstRest).every((task) => !task.core)).toBe(true)
    // Innen kjernen: familiene i rekkefølge
    const ranks = tasks.filter((task) => task.core).map((task) => cardFamilyRank(task.key))
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b))
    // Første kort er heksokinase-trinnet (veiens første kjernetrinn med enzymkort)
    expect(keys[0]).toBe('card:enzyme-of:hexokinase')
    // To kort for samme trinn står ikke rett etter hverandre
    for (let i = 1; i < keys.length; i += 1) {
      const a = keys[i - 1].split(':').at(-1)
      const b = keys[i].split(':').at(-1)
      expect(a === b && keys[i - 1] !== keys[i], `${keys[i - 1]} → ${keys[i]}`).toBe(false)
    }
  })

  test('forfalte først, kort som hviler tas ikke, og nye begrenses av dagens grense', () => {
    const due = step1.tasks[3].key
    const resting = step1.tasks[0].key
    const states = {
      [due]: { ...stateFor('good'), due: new Date(2026, 10, 19).toISOString() },
      [resting]: { ...stateFor('good'), due: new Date(2026, 10, 25).toISOString() },
    }
    const plan = planCards(step1, { results: {}, states }, now, 2)
    expect(plan.keys[0]).toBe(due)
    expect(plan.keys).not.toContain(resting)
    expect(plan.keys).toHaveLength(3)
    // Ingen plass til nye og ingenting forfalt: tom økt
    expect(
      planCards(step1, { results: {}, states: { [resting]: states[resting] } }, now, 0).keys,
    ).toEqual([])
    // Aldri flere enn SESSION_TASKS
    expect(planCards(step1, { results: {}, states: {} }, now, 99).keys).toHaveLength(SESSION_TASKS)
  })

  test('«Vis svar», så tre vurderinger: Husket ikke kommer igjen sist, én gang', () => {
    let session = startSession({
      areaId: 'area-glycolysis',
      step: 1,
      round: null,
      chunks: [{ keys: ['a', 'b'], names: 'enzymes' }],
      valueBefore: 0,
      seed: 1,
    })!
    expect(session.round).toBeNull()
    expect(rateCard(session, 'good')).toBe(session) // ikke før svaret er vist
    session = showAnswer(session)
    expect(session.phase.kind).toBe('shown')
    session = rateCard(session, 'again')
    expect(session.items.map((item) => item.key)).toEqual(['a', 'b', 'a'])
    expect(session.phase.kind).toBe('ask')
    session = rateCard(showAnswer(session), 'hard')
    expect(session.items).toHaveLength(3) // «Usikker» er bestått i FSRS og kommer ikke igjen
    expect(position(session)).toBeNull() // gjentakelsen
    session = rateCard(showAnswer(session), 'again')
    expect(session.items).toHaveLength(3) // en gjentakelse kommer ikke igjen
    expect(chunkFinished(session)).toBe(true)
    expect(roundTally(session)).toEqual({ correct: 0, total: 2 })
    expect(CARD_GRADES).toEqual(['again', 'hard', 'good'])
    expect(PRACTICE_UI.gradeLabels).toEqual({
      again: 'Husket ikke',
      hard: 'Usikker',
      good: 'Husket',
    })
  })

  test('trinn uten runder teller alltid; trinn 2 uten runde gjør det ikke', () => {
    expect(countsInRound(1, null)).toBe(true)
    expect(countsInRound(4, null)).toBe(true)
    expect(countsInRound(2, null)).toBe(false)
    expect(countsInRound(2, 'C')).toBe(true)
  })

  test('buildCardRound: dagens grense for nye, tom økt med «flere nye», ukjent tema er null', () => {
    const fresh = emptyProgress()
    const session = buildCardRound(stairs, fresh, 'area-glycolysis', now, 7)!
    expect(session.step).toBe(1)
    expect(session.items).toHaveLength(fresh.settings.newPerDay)
    expect(session.intro).toBeNull()
    // Dagens nye er tatt: tom økt, oppsummeringen tilbyr flere.
    const taken: Progress = {
      ...fresh,
      days: { [dayKey(now)]: { done: 10, newCards: fresh.settings.newPerDay, goal: 0 } },
    }
    expect(newRoomToday(taken, now)).toBe(0)
    const empty = buildCardRound(stairs, taken, 'area-glycolysis', now, 7)!
    expect(empty.items).toHaveLength(0)
    expect(chunkFinished(empty)).toBe(true)
    expect(unseenCards(glycolysis, taken)).toBe(step1.tasks.length)
    const more = buildCardRound(stairs, taken, 'area-glycolysis', now, 7, { extraNew: 4 })!
    expect(more.items).toHaveLength(4)
    expect(buildCardRound(stairs, fresh, 'area-nope', now, 7)).toBeNull()
    expect(
      buildCardRound(stairs, fresh, 'area-glycolysis', now, 7, { intro: { kind: 'choose' } })!
        .intro,
    ).toEqual({ kind: 'choose' })
  })

  test('vurderingen lagres som dagens kort: samme nøkkel, FSRS-tilstand og dagsforsøk', () => {
    const session = new ProgressSession(memoryStorage())
    session.load()
    const key = step1.tasks[0].key
    session.card(key, (previous) => scheduler.grade(previous, 'hard', now), 0.5, now)
    const saved = session.progress
    expect(saved.cards[key]).toBeDefined()
    expect(saved.results[key].history).toEqual([{ d: dayKey(now), s: 0.5 }])
    // Ett nytt kort er tatt i dag (grensen for nye kort)
    expect(saved.days[dayKey(now)].newCards).toBe(1)
    expect(dueCards(glycolysis, saved, now)).toBeLessThanOrEqual(1)
  })
})

/* ---------- kartet for et kort ---------- */

describe('trinn 1 på kartet (tabellen i SPEC 2.2)', () => {
  const hexEnzyme = graph.reactions.get('hexokinase')!.enzyme!

  test('enzyme-of: pilen markert, enzymnavnet blankt til «Vis svar»', () => {
    const view = cardView(graph, cardsById.get('card:enzyme-of:hexokinase')!, everywhere)
    expect(view.mark).toEqual({ kind: 'reaction', id: 'hexokinase' })
    expect(view.asked).toEqual([maskKey('enzymes', hexEnzyme)])
    expect(view.zoomOut).toBe(false)
    const theme = themePathways(graph, catalog, glycolysis.area, null)
    const resolved = recipeMask(graph, 'stage-1', theme, { asked: view.asked })
    expect(resolved.hides('enzymes', hexEnzyme)).toBe(true)
    // stoffene har navn
    expect(resolved.hides('metabolites', 'glucose')).toBe(false)
    // regulering og irreversibel-farge er skjult i temaet (§2.0)
    expect(resolved.hides('regulation', 'pfk1')).toBe(true)
  })

  test('reaction-of: enzymet markert og synlig, substrat og produkt blanke', () => {
    const view = cardView(graph, cardsById.get('card:reaction-of:hexokinase')!, everywhere)
    expect(view.mark).toEqual({ kind: 'reaction', id: 'hexokinase' })
    expect(view.asked).toContain(maskKey('metabolites', 'glucose'))
    expect(view.asked.every((key) => key.startsWith('metabolites:'))).toBe(true)
    expect(view.shown).toEqual([maskKey('enzymes', hexEnzyme)])
    const theme = themePathways(graph, catalog, glycolysis.area, null)
    const resolved = recipeMask(graph, 'stage-1', theme, view)
    for (const key of view.asked) {
      expect(resolved.hides('metabolites', key.slice('metabolites:'.length)), key).toBe(true)
    }
    expect(resolved.hides('enzymes', hexEnzyme)).toBe(false)
  })

  test('kompartmentkort: ingenting skjult, kartet zoomer ut etter svaret', () => {
    const pdh = stairOfArea(stairs, 'area-pdh-tca')!
    const keys = pdh.steps[0].tasks.map((task) => task.key)
    const enzymeCard = cardsById.get(
      keys.find((key) => key.startsWith('card:compartment-enzyme:'))!,
    )!
    const pathwayCard = cardsById.get(
      keys.find((key) => key.startsWith('card:compartment-pathway:'))!,
    )!
    for (const card of [enzymeCard, pathwayCard]) {
      const view = cardView(graph, card, everywhere)
      expect(view.asked).toEqual([])
      expect(view.zoomOut).toBe(true)
      expect(view.mark).not.toBeNull()
    }
    expect(cardView(graph, pathwayCard, everywhere).mark?.kind).toBe('pathway')
  })

  test('onMap: false: ingen markering, og linjen sier «ikke tegnet på kartet»', () => {
    const nowhere = (): boolean => false
    const view = cardView(graph, cardsById.get('card:enzyme-of:hexokinase')!, nowhere)
    expect(view.onMap).toBe(false)
    expect(view.mark).toBeNull()
    expect(PRACTICE_UI.notOnMap).toBe('ikke tegnet på kartet')
    const task = read('src/quiz/ui/CardTask.svelte')
    expect(task).toContain('{#if !view.onMap}<span class="off">{PRACTICE_UI.notOnMap}</span>{/if}')
    // Et tema som ikke er tegnet, får ikke «svakt markert»
    expect(task).toContain('PRACTICE_UI.themeNotDrawn')
    // Lipidene og kolesterolet er tegnet (moduluke 15): alle temaene har en tegnet vei.
    expect(stairOfArea(stairs, 'area-cholesterol')!.drawn).toBe(true)
    expect(stairOfArea(stairs, 'area-lipids')!.drawn).toBe(true)
    // Et tema uten tegnet vei er fortsatt mulig. Kartet slik det var før kolesterolet ble
    // tegnet (de tre veiene skrevet, ikke tegnet):
    const undrawn = new Set([
      'cholesterol-synthesis',
      'cholesterol-esterification',
      'bile-acid-synthesis',
    ])
    const before = {
      ...graph,
      pathways: new Map(
        [...graph.pathways].map(([id, p]) => [
          id,
          undrawn.has(id) ? { ...p, status: 'drafted' as const } : p,
        ]),
      ),
    }
    expect(stairOfArea(buildStairs(before, catalog, null), 'area-cholesterol')!.drawn).toBe(false)
  })

  test('alle navnekort i alle temaer gir gyldige maskenøkler, og en kilde eller «ingen kilde»', () => {
    for (const stair of stairs.areas) {
      const theme = themePathways(graph, catalog, stair.area, null)
      for (const task of stair.steps[0].tasks) {
        const card = cardsById.get(task.key) as Card
        const view = cardView(graph, card, everywhere)
        if (theme.length === 0) continue
        const resolved = recipeMask(graph, 'stage-1', theme, view)
        expect(resolved.unknownKeys, task.key).toEqual([])
        const source = cardSource(graph, card)
        expect(source === null || source.length > 0).toBe(true)
      }
    }
    expect(cardSource(graph, cardsById.get('card:enzyme-of:hexokinase')!)).toMatch(/\S/)
  })

  test('maskFor tar unntak (`shown`) foran hovedregelen', () => {
    const mask = maskFor('stage-1', ['glycolysis'], {
      asked: [maskKey('metabolites', 'glucose')],
      shown: [maskKey('enzymes', hexEnzyme)],
    })
    expect(mask.hide).toEqual([maskKey('metabolites', 'glucose')])
    expect(mask.show).toEqual([maskKey('enzymes', hexEnzyme)])
  })

  test('baksiden vises uendret fra cards.ts (isoenzymer og cardNotes), med «egenvurdert»', () => {
    const task = read('src/quiz/ui/CardTask.svelte')
    expect(task).toContain('cardBack(card, uptoWeek)')
    expect(task).toContain('PRACTICE_UI.selfRated')
    expect(task).toContain('quizProgress.card(')
    expect(task).toContain('scheduler.grade(previous, grade, now)')
    // tastene 1–3 og Enter
    expect(task).toMatch(/\/\^\[1-3\]\$\/\.test\(event\.key\)/)
    expect(task).toContain("event.key === 'Enter' || event.key === ' '")
    // Fokus flyttes ikke til en vurderingsknapp (Enter skal ikke vurdere ved et uhell)
    expect(task).not.toMatch(/querySelector\('button'\)/)
  })
})

/* ---------- første gang i temaet ---------- */

describe('første gang i et tema (SPEC 2.1)', () => {
  const journeys = loadJourneys(graph).journeys

  test('første gang: ingenting besvart, ingen «sett» og ingen forhåndstest', () => {
    const fresh = emptyProgress()
    expect(isFirstVisit(glycolysis, fresh)).toBe(true)
    expect(isFirstVisit(glycolysis, markStairDay(fresh, 'area-glycolysis', 'seen', now))).toBe(
      false,
    )
    expect(isFirstVisit(glycolysis, withCards({ [step1.tasks[0].key]: stateFor('good') }))).toBe(
      false,
    )
    const answered: Progress = {
      ...fresh,
      results: {
        [glycolysis.steps[1].tasks[0].key]: { n: 1, history: [{ d: '2026-11-19', s: 1 }] },
      },
    }
    expect(isFirstVisit(glycolysis, answered)).toBe(false)
  })

  test('«Se veien først»: glykolysen åpner reisen der glykolyseetappen begynner', () => {
    const theme = themePathways(graph, catalog, glycolysis.area, null)
    const stage = journeyStageFor(graph, journeys, theme)
    expect(stage).not.toBeNull()
    const def = journeys.find((journey) => journey.id === stage!.journey)!
    const owner = def.stages.find((s) =>
      s.steps.some((step) => 'reaction' in step && (step.id ?? step.reaction) === stage!.step),
    )
    expect(owner?.pathway && theme.includes(owner.pathway)).toBe(true)
  })

  test('uten reise: turen går langs veien i innholdets rekkefølge, bare tegnede trinn', () => {
    const area = stairOfArea(stairs, 'area-gluconeogenesis')!
    const theme = themePathways(graph, catalog, area.area, null)
    expect(journeyStageFor(graph, journeys, theme)).toBeNull()
    const stops = walkStops(graph, theme, everywhere)
    const first = pathwaySteps(graph, theme[0])[0].reaction.id
    expect(stops[0]).toBe(first)
    expect(new Set(stops).size).toBe(stops.length)
    expect(walkStops(graph, theme, () => false)).toEqual([])
    // Hvert trinn har en linje fra innholdet, eller linjen sier ærlig at den mangler.
    for (const stop of stops) {
      const line = oneLinerOf(graph, stop)
      expect(line === null || line.trim().length > 0).toBe(true)
    }
    expect(PRACTICE_UI.walkNoLine).toMatch(/ennå/)
  })

  test('turen: begrenset til trinnene, og «Start trinn 1» tar valget bort', () => {
    const base = startSession({
      areaId: 'area-glycolysis',
      step: 1,
      round: null,
      chunks: [{ keys: ['a'], names: 'enzymes' }],
      valueBefore: 0,
      seed: 1,
      intro: { kind: 'choose' },
    })!
    expect(currentItem(base)?.key).toBe('a')
    expect(beginWalk(base, [])).toBe(base)
    let walk = beginWalk(base, ['x', 'y', 'z'])
    expect(walk.intro).toEqual({ kind: 'walk', stops: ['x', 'y', 'z'], at: 0 })
    walk = walkTo(walk, 9)
    expect(walk.intro).toMatchObject({ at: 2 })
    walk = walkTo(walk, -3)
    expect(walk.intro).toMatchObject({ at: 0 })
    expect(skipIntro(walk).intro).toBeNull()
    expect(skipIntro(skipIntro(walk))).toEqual(skipIntro(walk))
  })

  test('«Prøv et eksamensspørsmål først» står mellom de to valgene fra Ø6 (bare med gjenganger)', () => {
    const task = read('src/quiz/ui/CardTask.svelte')
    const see = task.indexOf('PRACTICE_UI.introSeeFirst')
    const pre = task.indexOf('PRACTICE_UI.introPretest')
    const start = task.indexOf('PRACTICE_UI.introStart')
    expect(see).toBeGreaterThan(0)
    expect(pre).toBeGreaterThan(see)
    expect(start).toBeGreaterThan(pre)
    expect(task).toContain('{#if pretest}')
  })

  test('«sett» lagres i stairs[tema].seen, uten resultat og uten forfall', () => {
    const session = new ProgressSession(memoryStorage())
    session.load()
    session.markDay('area-glycolysis', 'seen', now)
    expect(session.progress.stairs['area-glycolysis'].seen).toBe(dayKey(now))
    expect(session.progress.results).toEqual({})
    expect(session.progress.cards).toEqual({})
  })
})

/* ---------- panelet «Øv» ---------- */

describe('panelet «Øv»: trinn 1 startes i kartet (SPEC 3.1)', () => {
  test('trinn 1 er en knapp (ikke en lenke til Øv-siden), og «Fortsett» starter det', () => {
    const starts: unknown[][] = []
    const { body } = render(PracticePanel, {
      props: {
        stairs,
        progress: emptyProgress(),
        areaId: 'area-glycolysis',
        due: 0,
        paused: false,
        onpick: () => {},
        onstart: (...args: unknown[]) => void starts.push(args),
        onresume: () => {},
      },
    })
    expect(body).not.toContain('href="#/ov/kort"')
    // Ikke begynt: «Start», ikke «Fortsett» (rettelse etter kontrollen av Ø4/Ø5).
    expect(body).toContain('Start trinn 1: Kjenn igjen')
    expect(body).not.toContain('Fortsett trinn 1: Kjenn igjen')
    expect(body).toContain('egenvurdert')
    expect(body).toMatch(/aria-label="Trinn 1 Kjenn igjen[^"]*\. Start\."/)
    // Ø5: trinn 3 startes også i kartet (med runde).
    expect(body).not.toContain('href="#/ov/regulering"')
    expect(body).toMatch(/aria-label="Trinn 3 Forstå[^"]*\. Start runde A\."/)
    // Ø6: trinn 4 startes også i kartet (høyre panel), ikke på Øv-siden.
    expect(body).not.toContain('href="#/ov/forklar"')
    expect(body).toMatch(/aria-label="Trinn 4 Eksamen[^"]*\. Start\."/)
    expect(read('src/map/rail/PracticePanel.svelte')).toContain(
      'onstart(stair.area.id, step, roundOf(step))',
    )
  })

  test('MapView: trinn 1 bygges med buildCardRound og vises i CardTask', () => {
    const view = read('src/views/MapView.svelte')
    expect(view).toContain('buildCardRound(stairs, quizProgress.saved, areaId, now, Date.now()')
    // Ø5: CardTask tar også trinn 3 runde C (kortene); runde A og B står i RegTask.
    expect(view).toContain(
      '{:else if taskShown && (practice.session?.step === 1 || practice.session?.step === 3)}',
    )
    expect(view).toContain('<CardTask')
    // Adressen uten trinn følger «Fortsett»
    expect(view).toMatch(/link\.step \?\?\s*continueStep\(/)
  })
})

/* ---------- småfeilene fra Ø3 ---------- */

describe('småfeilene fra Ø3', () => {
  test('a: «Kart» peker til #/kart mens en økt eller en maske står', () => {
    const shell = read('src/App.svelte')
    expect(shell).toMatch(
      /app\.selected\?\.kind === 'reaction' && practice\.session === null && app\.mask === null/,
    )
  })

  test('b: telefon: hintet står over svarlinjen, og spørsmålet viker etter bom og svar', () => {
    const task = read('src/quiz/ui/RecallTask.svelte')
    const retry = task.indexOf('<p class="retry" role="status">')
    const form = task.indexOf('<form class="ans" onsubmit={submit}>')
    expect(retry).toBeGreaterThan(0)
    expect(retry).toBeLessThan(form)
    expect(task).toMatch(/\.bq\.again,\s*\.bq\.answered,\s*\.show-target \{\s*display: none;/)
    expect(task).toMatch(/-webkit-line-clamp: 2;/)
    const card = read('src/quiz/ui/CardTask.svelte')
    expect(card).toMatch(/\.bq\.answered,\s*\.tag\.answered,/)
  })

  test('c: kladden hører til oppgaven, ikke til plassen i bolken', () => {
    practice.start({
      areaId: 'area-glycolysis',
      step: 2,
      round: 'C',
      intro: null,
      chunks: [{ keys: ['k1', 'k2'], names: 'enzymes' }],
      chunk: 0,
      items: [
        { key: 'k1', repeat: false },
        { key: 'k2', repeat: false },
      ],
      at: 0,
      phase: { kind: 'ask', tries: 0, confusion: null },
      first: {},
      filled: [],
      valueBefore: 0,
      seed: 1,
    } satisfies Session)
    practice.keepDraft('1:C:0:k1:false', 'glu')
    practice.keepDraft('1:C:0:k2:false', 'pfk')
    expect(practice.takeDraft('1:C:0:k2:false')).toBe('pfk')
    expect(practice.takeDraft('1:C:0:k1:false')).toBe('glu')
    expect(practice.takeDraft('1:C:0:k1:false')).toBe('')
    practice.end()
    const task = read('src/quiz/ui/RecallTask.svelte')
    expect(task).toContain('currentItem(session)?.key')
    expect(task).toContain('typed = practice.takeDraft(itemId)')
  })

  test('d: et alias med en forkortelse som del regnes ikke som hele navnet', () => {
    expect(nameParts('Fru 1,6-P2ase')).toEqual(['Fru', '1', '6', 'P2ase'])
    for (const part of ['PDH', 'G6P', 'Fru', 'P2ase', 'FBPase', 'CoA', 'II']) {
      expect(looksAbbreviatedPart(part), part).toBe(true)
    }
    for (const part of ['komplekset', 'dehydrogenase', 'D', 'β', 'I', 'c', '2', 'of', 'Pick']) {
      expect(looksAbbreviatedPart(part), part).toBe(false)
    }
    const known = allNameTargets(graph)
    const standard = standardOf(known)
    const enzymeNamed = (alias: string) =>
      [...graph.enzymes.values()].find((enzyme) => enzyme.name.aliases.includes(alias))!
    for (const alias of ['PDH-komplekset', 'G6P-dehydrogenase', 'Fru 1,6-P2ase', 'FBPase-2']) {
      const enzyme = enzymeNamed(alias)
      expect(enzyme, alias).toBeDefined()
      expect(looksAbbreviated(alias), alias).toBe(false) // den gamle regelen alene slapp dem
      expect(hasAbbreviatedPart(alias, enzyme.name, standard), alias).toBe(true)
      expect(fullNames(enzyme.name, standard), alias).not.toContain(alias)
      const target = known.find((t) => t.target === 'enzyme' && t.id === enzyme.id)!
      expect(checkName(alias, target, [], known), alias).toEqual({
        kind: 'correct',
        abbreviated: true,
      })
    }
    // Navn som bare har stoffnavn, stedsangivelser eller deler av hele navnet, står som hele.
    for (const alias of [
      'D-β-hydroksybutyratdehydrogenase',
      'acetoacetyl-CoA-tiolase',
      'malate transporter of the inner mitochondrial membrane',
      'karbamoylfosfatsyntetase I',
      'Niemann-Pick C1-like 1',
    ]) {
      const enzyme = enzymeNamed(alias)
      expect(enzyme, alias).toBeDefined()
      expect(fullNames(enzyme.name, standard), alias).toContain(alias)
    }
  })

  test('d: alle enzymaliaser i innholdet er klassifisert, og listen over forkortelsesdeler er kort', () => {
    const standard = standardOf(allNameTargets(graph))
    const withPart: string[] = []
    for (const enzyme of graph.enzymes.values()) {
      const full = fullNames(enzyme.name, standard)
      for (const alias of enzyme.name.aliases) {
        if (looksAbbreviated(alias)) {
          expect(full, alias).not.toContain(alias)
          continue
        }
        if (!full.includes(alias)) withPart.push(alias)
        // Ett av de to: hele navnet, eller et navn med en forkortelse som del
        expect(full.includes(alias) !== hasAbbreviatedPart(alias, enzyme.name, standard)).toBe(true)
      }
    }
    // Hver av dem har en del som ser ut som en forkortelse.
    for (const alias of withPart) {
      expect(nameParts(alias).some(looksAbbreviatedPart), alias).toBe(true)
    }
    expect(withPart).toEqual(
      expect.arrayContaining(['PDH-komplekset', 'G6P-dehydrogenase', 'Fru 1,6-P2ase', 'FBPase-2']),
    )
  })

  test('e: runde A flyr til et nivå der de blanke etikettene for navnetypen vises', () => {
    const canvas = read('src/map/MapCanvas.svelte')
    expect(canvas).toContain("names === 'enzymes' ? LOD_LIMITS.midNear[1] * 1.08")
    const view = read('src/views/MapView.svelte')
    expect(view).toContain('canvas?.fitTheme(theme, kind)')
    expect(read('src/quiz/ui/RecallTask.svelte')).toContain('onfit?.(names)')
  })
})
