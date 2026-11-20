// Tester for «Øv»: innholdet under content/questions/, generatorene (regulering,
// knutepunkter, kort, kartquiz), poengregning, planlegger, dagsmål og rekke, lagring med
// overgang mellom versjoner, mestring og ruter.
//
// Generatorene testes to ganger: mot en oppdiktet fikstur der fasiten er skrevet for hånd,
// og mot det ekte innholdet, der reglene (ett svar, sikre distraktorer, entydige kort)
// må holde for alt som lages.
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import {
  pathwayInFilter,
  reactionInFilter,
  weekIndex,
  weekMatches,
  weeksOf,
} from '../src/derive/moduleWeeks'
import {
  hasContent,
  pathwaysOfReaction,
  pathwaySteps,
  productsOf,
  substratesOf,
} from '../src/model/graph'
import { buildFromFiles, loadGraph, type RawFiles } from '../src/model/load'
import { formatProblem } from '../src/model/problem'
import { buildAreaIndex, earliestWeek, inPensum } from '../src/quiz/areas'
import { allNames } from '../src/model/names'
import { type Card, cardBack, equationText, generateCards } from '../src/quiz/cards'
import {
  areasUpTo,
  buildCatalog,
  filterQuestions,
  inScope,
  loadCatalog,
  practiceOrder,
  questionKey,
} from '../src/quiz/catalog'
import {
  generateHubItems,
  hubEntriesUpTo,
  hubEnzymesText,
  hubOthersText,
  hubPathwaysText,
  MIN_HUB_ENTRIES,
  scoredHubEntries,
} from '../src/quiz/hubs'
import { classifyQuizFile, loadQuiz, parseQuiz } from '../src/quiz/load'
import { generateMapPrompts, mapRound, matchesName, normalizeName } from '../src/quiz/mapquiz'
import {
  type CatalogItem,
  correctTwoDaysRunning,
  itemValue,
  levelOf,
  MASTERY_RULES,
  masteryExplanation,
  masteryOf,
  milestonesOf,
  newlyReached,
  PART_WEIGHTS,
  weakestPart,
} from '../src/quiz/mastery'
import {
  BACKUP_REMINDER_DAYS,
  dayKey,
  emptyProgress,
  exportProgress,
  GRACE_WINDOW_DAYS,
  lastScore,
  MAX_HISTORY,
  MIGRATIONS,
  parseProgress,
  practiceDaysSinceBackup,
  type Progress,
  PROGRESS_VERSION,
  recordAnswers,
  recordCard,
  serializeProgress,
  shiftDay,
  STREAK_RULES,
  streakOf,
  withSettings,
} from '../src/quiz/progress'
import {
  conditionText,
  generateRegulationItems,
  isBroadRegulator,
  isSafeDistractor,
  MAX_DISTRACTORS,
  regulationItemUpTo,
  scoreRow,
} from '../src/quiz/regulation'
import {
  createFsrsScheduler,
  formatInterval,
  GRADES,
  isDue,
  planSession,
  repeatsThisSession,
  returnsThisSession,
  type SrsState,
  upcoming,
} from '../src/quiz/scheduler'
import { FIRST_MODULE_WEEK, LAST_MODULE_WEEK } from '../src/quiz/schema'
import { explainScore, formatPercent, formatPoints, questionScore } from '../src/quiz/scoring'
import { hasBareWeek, joinList, mentionsName, sentences, stableShuffle } from '../src/quiz/text'
import {
  mapHrefForPensum,
  pensumAsWeekFilter,
  pensumFromMapWeek,
  sameSelection,
} from '../src/quiz/weekLink'
import {
  formatRoute,
  parseHash,
  parseWeekQuery,
  QUIZ_TABS,
  usesWeekQuery,
} from '../src/store/route'

/* ---------- fikstur: oppdiktet innhold, ingen ekte biokjemi ---------- */

const review = 'review: { status: draft }'

function reaction(
  id: string,
  from: string,
  to: string,
  extra: string[] = [],
  reversible = false,
  compartment = 'room',
): string {
  return [
    `- id: ${id}`,
    `  name: { nb: trinn ${id}, en: step ${id} }`,
    `  enzyme: ${id}-enzyme`,
    `  compartment: ${compartment}`,
    '  participants:',
    `    - { m: ${from}, side: in, role: main }`,
    `    - { m: ${to}, side: out, role: main }`,
    `  reversible: ${reversible}`,
    `  core: { oneLiner: Stoff ${from} blir til stoff ${to}. }`,
    ...extra,
    `  ${review}`,
  ].join('\n')
}

const FIXTURE: RawFiles = {
  'content/compartments.yaml': [
    '- { id: room, name: { nb: rommet, en: the room }, kind: space }',
    '- { id: attic, name: { nb: loftet, en: the attic }, kind: space }',
  ].join('\n'),
  'content/metabolites.yaml': [
    '- { id: aa, name: { nb: alfastoff, en: alpha }, kind: main }',
    '- id: bb',
    '  name: { nb: betastoff, en: beta }',
    '  kind: main',
    '  hub: true',
    '  junctions:',
    '    - { pathway: later, note: Går videre til en vei som ikke er skrevet ennå. }',
    '    - { pathway: main-way, note: Står allerede som trinn og skal ikke telles to ganger. }',
    '- { id: cc, name: { nb: gammastoff, en: gamma }, kind: main }',
    '- { id: dd, name: { nb: deltastoff, en: delta }, kind: main }',
    '- { id: xx, name: { nb: iksstoff, en: ex, abbr: XX }, kind: regulator-only }',
    '- { id: yy, name: { nb: ypsilonstoff, en: why }, kind: regulator-only }',
    '- { id: hh, name: { nb: hormonet, en: the hormone }, kind: signal }',
    '- { id: hi, name: { nb: ladet, en: charged, abbr: HI }, kind: currency, pairedWith: lo }',
    '- { id: lo, name: { nb: brukt, en: spent, abbr: LO }, kind: currency, pairedWith: hi }',
  ].join('\n'),
  'content/enzymes.yaml': ['r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8']
    .map((id) =>
      [
        `- id: ${id}-enzyme`,
        `  name: { nb: enzym ${id}, en: enzyme ${id} }`,
        '  kind: enzyme',
        ...(id === 'r2'
          ? [
              '  cofactors:',
              '    - { name: { nb: hjelper, en: helper }, role: coenzyme, vitamin: B1 }',
            ]
          : []),
        `  ${review}`,
      ].join('\n'),
    )
    .join('\n'),
  'content/reactions.yaml': [
    reaction('r1', 'aa', 'bb', [
      '  flags: [rate-limiting]',
      '  regulation:',
      '    - { by: xx, effect: activates, mechanism: allosteric, note: Mer av det som trengs. }',
      '    - { by: hh, effect: inhibits, mechanism: covalent, tissues: [liver], note: Signal om hvile. }',
      '    - { by: hi, effect: inhibits, mechanism: allosteric, note: Nok energi. }',
    ]),
    reaction(
      'r2',
      'bb',
      'cc',
      [
        '  regulation:',
        '    - { by: yy, effect: inhibits, mechanism: allosteric, note: Bremser når det er nok. }',
      ],
      true,
    ),
    reaction('r3', 'cc', 'dd', [
      '  regulation:',
      '    - by: yy',
      '      effect: activates',
      '      mechanism: allosteric',
      '      note: Virker sammen med iksstoff i dette trinnet.',
    ]),
    reaction('r4', 'dd', 'aa', [], true),
    // iksstoff er med i reaksjonen, så det kan ikke være en distraktor for den.
    [
      '- id: r5',
      '  name: { nb: trinn r5, en: step r5 }',
      '  enzyme: r5-enzyme',
      '  compartment: room',
      '  participants:',
      '    - { m: aa, side: in, role: main }',
      '    - { m: xx, side: in, role: co }',
      '    - { m: dd, side: out, role: main }',
      '  reversible: false',
      '  core: { oneLiner: En snarvei. }',
      '  regulation:',
      '    - { by: yy, effect: inhibits, mechanism: allosteric, note: Bremser snarveien. }',
      `  ${review}`,
    ].join('\n'),
    // Samme substrat og produkt som r1, annet enzym, samme rom: flertydig.
    reaction('r6', 'aa', 'bb'),
    // Samme substrat og produkt som hverandre, men i hvert sitt rom: entydig med rommet.
    reaction('r7', 'cc', 'aa', [], false, 'room'),
    reaction('r8', 'cc', 'aa', [], false, 'attic'),
  ].join('\n'),
  'content/pathways.yaml': [
    '- id: main-way',
    '  name: { nb: hovedveien, en: the main way }',
    '  status: drafted',
    '  topology: cycle',
    '  compartments: [room]',
    '  steps: [{ reaction: r1 }, { reaction: r2 }, { reaction: r3 }, { reaction: r4 }]',
    `  ${review}`,
    '- id: side-way',
    '  name: { nb: sideveien, en: the side way }',
    '  status: drafted',
    '  topology: branched',
    '  compartments: [room, attic]',
    '  steps: [{ reaction: r5 }, { reaction: r6 }, { reaction: r7 }, { reaction: r8 }, { reaction: r2, dir: reverse }]',
    `  ${review}`,
    '- id: later',
    '  name: { nb: senere vei, en: later way }',
    '  status: planned',
    `  ${review}`,
  ].join('\n'),
}

const AREAS = [
  '- id: area-one',
  '  name: { nb: Første område, en: First area }',
  '  moduleWeek: 13',
  '  pathways: [main-way]',
  `  ${review}`,
  '- id: area-two',
  '  name: { nb: Andre område, en: Second area }',
  '  moduleWeek: 14',
  '  pathways: [side-way]',
  `  ${review}`,
].join('\n')

function fixture() {
  const { graph } = buildFromFiles(FIXTURE)
  const quiz = parseQuiz({ 'content/questions/areas.yaml': AREAS }, graph)
  const index = buildAreaIndex(graph, quiz.content.areas)
  return { graph, quiz, index }
}

function question(lines: string[]): string {
  return [
    '- id: q-test',
    '  area: area-one',
    '  moduleWeek: 13',
    '  topic: Et tema',
    '  type: explain',
    '  points: 3',
    '  origin: lecture',
    '  prompt: Forklar kort.',
    '  keywords: [første stikkord, andre stikkord]',
    '  review: { status: draft, sources: [] }',
    ...lines,
  ].join('\n')
}

function problemsFor(yaml: string): string[] {
  const { graph } = buildFromFiles(FIXTURE)
  const files = { 'content/questions/areas.yaml': AREAS, 'content/questions/test.yaml': yaml }
  return parseQuiz(files, graph).problems.map(formatProblem)
}

/* ---------- innholdet ---------- */

describe('innholdet til Øv', () => {
  const { content, problems } = loadQuiz()
  const { graph } = loadGraph()

  test('filene under content/questions leses uten feil', () => {
    expect(problems.map(formatProblem)).toEqual([])
  })

  test('minst 45 spørsmål, fordelt på alle områdene', () => {
    expect(content.questions.length).toBeGreaterThanOrEqual(45)
    for (const area of content.areas) {
      const own = content.questions.filter((entry) => entry.area === area.id)
      expect(own.length, area.id).toBeGreaterThanOrEqual(5)
    }
  })

  test('alt er utkast, og ingenting er satt til sjekket', () => {
    for (const entry of [...content.areas, ...content.questions]) {
      expect(entry.review.status, entry.id).toBe('draft')
    }
  })

  test('hvert spørsmål har moduluke, vekttall, minst to stikkord og en kilde', () => {
    for (const entry of content.questions) {
      expect(entry.moduleWeek, entry.id).toBeGreaterThanOrEqual(FIRST_MODULE_WEEK)
      expect(entry.moduleWeek, entry.id).toBeLessThanOrEqual(LAST_MODULE_WEEK)
      expect(entry.points, entry.id).toBeGreaterThanOrEqual(1)
      expect(entry.keywords.length, entry.id).toBeGreaterThanOrEqual(2)
      expect(entry.review.sources.length, entry.id).toBeGreaterThan(0)
      for (const ref of entry.review.sources) {
        expect(graph.sources.has(ref.source), `${entry.id}: ${ref.source}`).toBe(true)
        // Et sidetall skal alltid stå, ellers kan stikkordene ikke kontrolleres.
        expect(ref.loc, `${entry.id}: ${ref.source}`).toMatch(/^s\. \d+/)
      }
    }
  })

  test('alle lenkene peker på noe som finnes', () => {
    for (const entry of content.questions) {
      for (const id of entry.links.pathways) expect(graph.pathways.has(id), id).toBe(true)
      for (const id of entry.links.reactions) expect(graph.reactions.has(id), id).toBe(true)
      for (const id of entry.links.enzymes) expect(graph.enzymes.has(id), id).toBe(true)
      for (const id of entry.links.metabolites) expect(graph.metabolites.has(id), id).toBe(true)
    }
  })

  test('et stikkord som ikke er fra forelesningen, sier hvor det kommer fra', () => {
    const additions = content.questions.flatMap((entry) =>
      entry.keywords.filter((keyword) => !keyword.lecture),
    )
    expect(additions.length).toBeGreaterThan(0)
    for (const keyword of additions) expect(keyword.note).toMatch(/^Ikke fra forelesning/)
  })

  test('spørsmålene som er stilt flere ganger, er merket', () => {
    const repeated = content.questions.filter((entry) => entry.askedRepeatedly)
    expect(repeated.length).toBeGreaterThanOrEqual(6)
    for (const entry of repeated) expect(entry.origin, entry.id).toBe('exam-paraphrased')
  })

  test('hver vei med innhold står i et område', () => {
    const index = buildAreaIndex(graph, content.areas)
    expect(index.unassigned.map((pathway) => pathway.id)).toEqual([])
  })
})

describe('validering av spørsmål', () => {
  test('et gyldig spørsmål gir ingen feil, bortsett fra manglende kilde', () => {
    expect(problemsFor(question([]))).toEqual([
      expect.stringContaining('ingen kilde (review.sources)'),
    ])
  })

  test('ukjente id-er i lenkene meldes', () => {
    const found = problemsFor(question(['  links: { reactions: [nope], pathways: [main-way] }']))
    expect(found.join('\n')).toContain('reaksjonen «nope» finnes ikke')
    expect(found.join('\n')).not.toContain('main-way')
  })

  test('ukjent område meldes', () => {
    const yaml = question([]).replace('area: area-one', 'area: area-nope')
    expect(problemsFor(yaml).join('\n')).toContain('området «area-nope» finnes ikke')
  })

  test('«uke N» uten «modul» foran meldes, i spørsmål, stikkord og notat', () => {
    const inPrompt = question([]).replace('Forklar kort.', 'Forklar stoffet fra uke 13.')
    expect(problemsFor(inPrompt).join('\n')).toContain('skriv «moduluke N»')
    const inKeyword = question([]).replace('første stikkord', 'forelest i uke 14')
    expect(problemsFor(inKeyword).join('\n')).toContain('keywords[0]')
    const fine = question([]).replace('Forklar kort.', 'Forklar stoffet fra moduluke 13.')
    expect(problemsFor(fine).join('\n')).not.toContain('skriv «moduluke N»')
  })

  test('vekttall, stikkord og moduluke kontrolleres av skjemaet', () => {
    const points = question([]).replace('points: 3', 'points: 0.3')
    expect(problemsFor(points).join('\n')).toContain('points')
    const keywords = question([]).replace(
      'keywords: [første stikkord, andre stikkord]',
      'keywords: [bare ett]',
    )
    expect(problemsFor(keywords).join('\n')).toContain('keywords')
    const week = question([]).replace('  moduleWeek: 13\n', '')
    expect(problemsFor(week).join('\n')).toContain('moduleWeek')
    const late = question([]).replace('moduleWeek: 13', 'moduleWeek: 47')
    expect(problemsFor(late).join('\n')).toContain('moduluke må være 30 eller tidligere')
  })

  test('samme stikkord to ganger, og tillegg uten notat, meldes', () => {
    const twice = question([]).replace('andre stikkord', 'Første stikkord')
    expect(problemsFor(twice).join('\n')).toContain('samme stikkord står to ganger')
    const addition = question([]).replace(
      'keywords: [første stikkord, andre stikkord]',
      'keywords: [første stikkord, { text: et tillegg, lecture: false }]',
    )
    expect(problemsFor(addition).join('\n')).toContain('trenger note')
  })

  test('need og bonus kontrolleres: minst to tellende stikkord, og need færre enn dem', () => {
    const three = 'keywords: [første stikkord, andre stikkord, tredje stikkord]'
    const base = question([]).replace('keywords: [første stikkord, andre stikkord]', three)
    expect(problemsFor(`${base}\n  need: 2`).join('\n')).not.toContain('need')
    expect(problemsFor(`${base}\n  need: 3`).join('\n')).toContain(
      'need må være lavere enn antall tellende stikkord',
    )
    const bonus = question([]).replace(
      'keywords: [første stikkord, andre stikkord]',
      'keywords: [første stikkord, { text: et tillegg, bonus: true }]',
    )
    expect(problemsFor(bonus).join('\n')).toContain('minst to stikkord som teller')
  })

  test('id-en må begynne med q- og være unik', () => {
    const prefix = question([]).replace('id: q-test', 'id: test')
    expect(problemsFor(prefix).join('\n')).toContain('begynner med «q-»')
    expect(problemsFor(`${question([])}\n${question([])}`).join('\n')).toContain('allerede brukt')
    // En id som finnes i innholdet til kartet, er opptatt.
    const taken = question([]).replace('id: q-test', 'id: r1')
    expect(problemsFor(taken).join('\n')).toMatch(/begynner med «q-»/)
  })

  test('områder: ukjent vei, planlagt vei og vei i to områder meldes', () => {
    const { graph } = buildFromFiles(FIXTURE)
    const broken = [
      AREAS,
      '- id: area-three',
      '  name: { nb: Tredje, en: Third }',
      '  moduleWeek: 14',
      '  pathways: [nope, later, main-way]',
      `  ${review}`,
    ].join('\n')
    const found = parseQuiz({ 'content/questions/areas.yaml': broken }, graph)
      .problems.map(formatProblem)
      .join('\n')
    expect(found).toContain('veien «nope» finnes ikke')
    expect(found).toContain('bare planlagt')
    expect(found).toContain('står allerede i area-one')
  })

  test('filplassering', () => {
    expect(classifyQuizFile('content/questions/areas.yaml')).toBe('area')
    expect(classifyQuizFile('/content/questions/glycolysis.yaml')).toBe('question')
    expect(classifyQuizFile('content/questions/deep/x.yaml')).toBeNull()
    expect(classifyQuizFile('content/reactions/x.yaml')).toBeNull()
  })
})

describe('teksthjelpere', () => {
  test('hasBareWeek', () => {
    expect(hasBareWeek('forelest i uke 13')).toBe(true)
    expect(hasBareWeek('Uke 14 handler om dette')).toBe(true)
    expect(hasBareWeek('i uken 3')).toBe(true)
    expect(hasBareWeek('forelest i moduluke 13')).toBe(false)
    expect(hasBareWeek('Moduluke 14')).toBe(false)
    expect(hasBareWeek('en uke senere')).toBe(false)
  })

  test('mentionsName treffer bare hele ord', () => {
    expect(mentionsName('mye cAMP', 'AMP')).toBe(false)
    expect(mentionsName('mye AMP i cellen', 'amp')).toBe(true)
    expect(mentionsName('isositrat', 'sitrat')).toBe(false)
    expect(mentionsName('ATP-syntasen', 'ATP')).toBe(true)
  })

  test('setninger, lister og stabil stokking', () => {
    expect(sentences('Én. To: tre? Fire!')).toEqual(['Én.', 'To:', 'tre?', 'Fire!'])
    expect(joinList(['a'])).toBe('a')
    expect(joinList(['a', 'b', 'c'])).toBe('a, b og c')
    const items = ['a', 'b', 'c', 'd', 'e']
    expect(stableShuffle(items, (item) => item)).toEqual(stableShuffle(items, (item) => item))
    expect([...stableShuffle(items, (item) => item)].sort()).toEqual(items)
  })
})

/* ---------- Hva skjer når ---------- */

describe('reguleringsoppgaver, fikstur', () => {
  const { graph, index } = fixture()
  const items = generateRegulationItems(graph, index)
  const byId = new Map(items.map((item) => [item.id, item]))
  const rowsOf = (id: string): Record<string, string> =>
    Object.fromEntries((byId.get(id)?.rows ?? []).map((row) => [row.reaction.id, row.expected]))

  test('fiksturen ble lest', () => {
    expect(graph.reactions.size).toBe(8)
    expect(index.areas.map((area) => area.id)).toEqual(['area-one', 'area-two'])
  })

  test('en allosterisk regulator får trinnet sitt og bare sikre distraktorer', () => {
    // r2 er regulert allosterisk og nevner ikke iksstoff: sikker distraktor.
    // r3 nevner iksstoff i et notat, og r4 er ikke regulert: ingen av dem er med.
    expect(rowsOf('regitem:xx:area-one')).toEqual({ r1: 'activates', r2: 'none' })
    // I det andre området er iksstoff med i r5, og r6 til r8 er ikke regulert.
    expect(byId.has('regitem:xx:area-two')).toBe(false)
  })

  test('et signal får aldri distraktorer', () => {
    const hormone = graph.metabolites.get('hh')
    expect(hormone && isBroadRegulator(graph, hormone)).toBe(true)
    expect(rowsOf('regitem:hh:area-one')).toEqual({ r1: 'inhibits' })
    expect(byId.get('regitem:hh:area-one')?.rows[0].tissues).toEqual(['liver'])
  })

  test('en regulator virker på flere trinn, og oppgaven deles per område', () => {
    expect(rowsOf('regitem:yy:area-one')).toEqual({ r1: 'none', r2: 'inhibits', r3: 'activates' })
    expect(rowsOf('regitem:yy:area-two')).toEqual({ r5: 'inhibits' })
  })

  test('betingelsen formuleres etter hva regulatoren er', () => {
    const text = (id: string): string => {
      const item = byId.get(id)
      return item ? conditionText(item) : ''
    }
    expect(text('regitem:hh:area-one')).toBe('hormonet')
    expect(text('regitem:xx:area-one')).toBe('høy konsentrasjon av iksstoff')
    expect(text('regitem:hi:area-one')).toBe('høyt forhold HI/LO')
  })

  test('scoreRow', () => {
    const row = byId.get('regitem:xx:area-one')?.rows.find((entry) => entry.reaction.id === 'r1')
    expect(row && scoreRow(row, 'activates')).toBe(1)
    expect(row && scoreRow(row, 'none')).toBe(0)
    expect(row && scoreRow(row, undefined)).toBe(0)
  })
})

describe('reguleringsoppgaver, ekte innhold', () => {
  const { graph } = loadGraph()
  const catalog = loadCatalog()
  const items = catalog.regulation

  test('samme innhold gir samme oppgaver', () => {
    const again = generateRegulationItems(graph, catalog.index)
    expect(again.map((item) => [item.id, item.rows.map((row) => row.key)])).toEqual(
      items.map((item) => [item.id, item.rows.map((row) => row.key)]),
    )
  })

  test('hver rad har nøyaktig ett riktig svar, og hver nøkkel står én gang', () => {
    expect(items.length).toBeGreaterThan(20)
    const keys = new Set<string>()
    for (const item of items) {
      expect(item.rows.length, item.id).toBeGreaterThan(0)
      for (const row of item.rows) {
        expect(keys.has(row.key), row.key).toBe(false)
        keys.add(row.key)
        expect(['activates', 'inhibits', 'none']).toContain(row.expected)
        if (row.expected === 'none') {
          expect(row.entries, row.key).toEqual([])
        } else {
          // Fasiten er det innføringene sier, og de er enige.
          expect(row.entries.length, row.key).toBeGreaterThan(0)
          for (const entry of row.entries) {
            expect(entry.by, row.key).toBe(item.regulator.id)
            expect(entry.effect, row.key).toBe(row.expected)
          }
          // Alle innføringene for regulatoren på reaksjonen er med.
          const all = row.reaction.regulation.filter((entry) => entry.by === item.regulator.id)
          expect(row.entries, row.key).toEqual(all)
        }
      }
      // Radene skilles fra hverandre på navn og presisering.
      const labels = item.rows.map((row) => `${row.label}|${row.sublabel ?? ''}`)
      expect(new Set(labels).size, item.id).toBe(labels.length)
    }
  })

  test('en distraktor er ikke regulert av betingelsen, verken direkte eller i teksten', () => {
    let distractors = 0
    for (const item of items) {
      const own = item.rows.filter((row) => row.expected === 'none')
      expect(own.length, item.id).toBeLessThanOrEqual(MAX_DISTRACTORS)
      distractors += own.length
      const ids = [item.regulator.id, ...(item.pair ? [item.pair.id] : [])]
      for (const row of own) {
        expect(isBroadRegulator(graph, item.regulator), row.key).toBe(false)
        expect(isSafeDistractor(graph, item.regulator, row.reaction), row.key).toBe(true)
        // Kontrollert uavhengig av isSafeDistractor: ingen av enzymets reaksjoner har
        // regulatoren (eller motparten) som regulator eller deltaker.
        for (const sibling of graph.reactions.values()) {
          if (sibling.enzyme !== row.enzyme.id) continue
          for (const entry of sibling.regulation) expect(ids, row.key).not.toContain(entry.by)
          for (const p of sibling.participants) expect(ids, row.key).not.toContain(p.m)
        }
        // Samme enzym står ikke også som regulert i oppgaven.
        const targets = item.rows.filter((other) => other.expected !== 'none')
        expect(
          targets.map((other) => other.enzyme.id),
          row.key,
        ).not.toContain(row.enzyme.id)
      }
    }
    // Få, men sikre: reglene fjerner heller en distraktor for mye enn å påstå
    // «påvirkes ikke» om noe forelesningen sier påvirkes.
    expect(distractors).toBeGreaterThanOrEqual(3)
  })

  test('hormoner og andre brede signaler har ingen distraktorer', () => {
    for (const item of items) {
      if (!isBroadRegulator(graph, item.regulator)) continue
      expect(
        item.rows.every((row) => row.expected !== 'none'),
        item.id,
      ).toBe(true)
    }
    for (const id of ['insulin', 'glucagon', 'adrenaline', 'amp', 'calcium', 'atp']) {
      const regulator = graph.metabolites.get(id)
      expect(regulator && isBroadRegulator(graph, regulator), id).toBe(true)
    }
  })

  test('fasit skrevet uavhengig av generatoren', () => {
    const expected = (itemId: string, reactionId: string): string | undefined =>
      items.find((item) => item.id === itemId)?.rows.find((row) => row.reaction.id === reactionId)
        ?.expected
    expect(expected('regitem:insulin:area-glycogen', 'glycogen-synthase')).toBe('activates')
    expect(expected('regitem:insulin:area-glycogen', 'glycogen-phosphorylase')).toBe('inhibits')
    expect(expected('regitem:glucagon:area-glycogen', 'glycogen-phosphorylase')).toBe('activates')
    expect(expected('regitem:fructose-2-6-bisphosphate:area-glycolysis', 'pfk1')).toBe('activates')
    expect(expected('regitem:fructose-2-6-bisphosphate:area-gluconeogenesis', 'fbpase1')).toBe(
      'inhibits',
    )
    expect(expected('regitem:malonyl-coa:area-fat', 'cpt1')).toBe('inhibits')
    expect(expected('regitem:nadh:area-pdh-tca', 'isocitrate-dehydrogenase')).toBe('inhibits')
    expect(expected('regitem:acetyl-coa:area-pdh-tca', 'pyruvate-carboxylase')).toBe('activates')
    expect(expected('regitem:citrate:area-glycolysis', 'pfk1')).toBe('inhibits')
  })

  const rowsOf = (itemId: string): Record<string, string> =>
    Object.fromEntries(
      (items.find((item) => item.id === itemId)?.rows ?? []).map((row) => [
        row.reaction.id,
        row.expected,
      ]),
    )

  test('funn: høy glukose påstår ikke at PFK-1 er upåvirket', () => {
    // Forelesningen: høyt blodsukker → insulin → mer fruktose-2,6-bisfosfat → PFK-1
    // aktiveres. Innholdet sier at insulin og glukagon signaliserer blodsukkeret, så
    // glukose virker bredt, og «påvirkes ikke» kan ikke påstås om noe enzym.
    const glucose = graph.metabolites.get('glucose')
    expect(glucose && isBroadRegulator(graph, glucose)).toBe(true)
    expect(rowsOf('regitem:glucose:area-glycolysis')).toEqual({ hexokinase: 'activates' })
    expect(rowsOf('regitem:glucose:area-glycogen')).toEqual({
      'glycogen-phosphorylase': 'inhibits',
    })
  })

  test('funn: en regulator er ikke «uten virkning» ett ledd nedenfor trinnet den styrer', () => {
    // Fruktose-2,6-bisfosfat aktiverer PFK-1, produktet fruktose-1,6-bisfosfat aktiverer
    // pyruvatkinase (foroverkobling). Da kan ikke pyruvatkinase stå som «påvirkes ikke».
    expect(rowsOf('regitem:fructose-2-6-bisphosphate:area-glycolysis')).toEqual({
      pfk1: 'activates',
    })
    // Samme kjede for alt annet som styrer PFK-1.
    for (const item of items) {
      if (!item.rows.some((row) => row.reaction.id === 'pfk1' && row.expected !== 'none')) continue
      const pk = item.rows.find((row) => row.reaction.id === 'pyruvate-kinase')
      expect(pk?.expected, item.id).not.toBe('none')
    }
    const f26bp = graph.metabolites.get('fructose-2-6-bisphosphate')
    const pk = graph.reactions.get('pyruvate-kinase')
    expect(f26bp && pk && isSafeDistractor(graph, f26bp, pk)).toBe(false)
  })

  test('funn: enzymene i signalkjeden står med tilstand, ikke bare navn', () => {
    const text = (id: string): string => {
      const item = items.find((candidate) => candidate.id === id)
      return item ? conditionText(item) : ''
    }
    expect(text('regitem:phosphorylase-kinase:area-glycogen')).toBe('aktiv fosforylasekinase')
    expect(text('regitem:protein-kinase-a:area-glycogen')).toBe('aktiv proteinkinase A')
    expect(text('regitem:protein-phosphatase-1:area-glycogen')).toBe('aktiv proteinfosfatase 1')
    // Hormonene står som før.
    expect(text('regitem:insulin:area-glycogen')).toBe('insulin')
  })

  test('funn: der kildene er uenige, godtas også «påvirkes ikke»', () => {
    const row = (itemId: string, reactionId: string) =>
      items
        .find((item) => item.id === itemId)
        ?.rows.find((candidate) => candidate.reaction.id === reactionId)
    // ADP på PFK-1 står i lærebokfigurene, men ikke i foreleserens punktliste.
    const adp = row('regitem:adp:area-glycolysis', 'pfk1')
    expect(adp?.expected).toBe('activates')
    expect(adp?.contested).toBeTruthy()
    expect(adp && scoreRow(adp, 'activates')).toBe(1)
    expect(adp && scoreRow(adp, 'none')).toBe(1)
    expect(adp && scoreRow(adp, 'inhibits')).toBe(0)
    // NADH på isositratdehydrogenase står ikke på forelesningens figur.
    const nadh = row('regitem:nadh:area-pdh-tca', 'isocitrate-dehydrogenase')
    expect(nadh?.contested).toMatch(/^Ikke fra forelesning/)
    expect(nadh && scoreRow(nadh, 'none')).toBe(1)
    // En vanlig rad godtar bare fasiten.
    const plain = row('regitem:malonyl-coa:area-fat', 'cpt1')
    expect(plain?.contested).toBeUndefined()
    expect(plain && scoreRow(plain, 'none')).toBe(0)
    // Hver omstridt rad i områdefilen finnes som rad i en oppgave.
    for (const area of catalog.index.areas) {
      for (const entry of area.contested) {
        expect(
          row(`regitem:${entry.by}:${area.id}`, entry.reaction)?.contested,
          `${area.id}: ${entry.by} på ${entry.reaction}`,
        ).toBe(entry.note)
      }
    }
  })
})

describe('reguleringsoppgaver, reglene for brede regulatorer', () => {
  const build = (files: RawFiles) => {
    const { graph } = buildFromFiles(files)
    const quiz = parseQuiz({ 'content/questions/areas.yaml': AREAS }, graph)
    const index = buildAreaIndex(graph, quiz.content.areas)
    const items = generateRegulationItems(graph, index)
    const rowsOf = (id: string): Record<string, string> =>
      Object.fromEntries(
        (items.find((item) => item.id === id)?.rows ?? []).map((row) => [
          row.reaction.id,
          row.expected,
        ]),
      )
    return { graph, rowsOf }
  }

  test('et stoff som et signal følger nivået av, får ingen distraktorer', () => {
    // Uendret fikstur: ypsilonstoff får r1 som distraktor.
    expect(build(FIXTURE).rowsOf('regitem:yy:area-one')).toEqual({
      r1: 'none',
      r2: 'inhibits',
      r3: 'activates',
    })
    // Sier innholdet at hormonet skilles ut når det er mye ypsilonstoff, virker stoffet
    // bredt gjennom hormonet.
    const files = {
      ...FIXTURE,
      'content/metabolites.yaml': FIXTURE['content/metabolites.yaml'].replace(
        '- { id: hh, name: { nb: hormonet, en: the hormone }, kind: signal }',
        '- { id: hh, name: { nb: hormonet, en: the hormone }, kind: signal, note: Skilles ut når det er mye ypsilonstoff. }',
      ),
    }
    const { graph, rowsOf } = build(files)
    const yy = graph.metabolites.get('yy')
    expect(yy && isBroadRegulator(graph, yy)).toBe(true)
    expect(rowsOf('regitem:yy:area-one')).toEqual({ r2: 'inhibits', r3: 'activates' })
    // Et alias teller som navnet.
    const alias = {
      ...FIXTURE,
      'content/metabolites.yaml': FIXTURE['content/metabolites.yaml']
        .replace(
          '- { id: yy, name: { nb: ypsilonstoff, en: why }, kind: regulator-only }',
          '- { id: yy, name: { nb: ypsilonstoff, en: why, aliases: [blodypsilon] }, kind: regulator-only }',
        )
        .replace(
          '- { id: hh, name: { nb: hormonet, en: the hormone }, kind: signal }',
          '- { id: hh, name: { nb: hormonet, en: the hormone }, kind: signal, note: Signal om høyt blodypsilon. }',
        ),
    }
    expect(build(alias).rowsOf('regitem:yy:area-one')).toEqual({ r2: 'inhibits', r3: 'activates' })
  })

  test('et trinn ett ledd nedenfor det regulerte trinnet er ikke en distraktor', () => {
    // Uendret fikstur: iksstoff aktiverer r1, og r2 er en sikker distraktor.
    expect(build(FIXTURE).rowsOf('regitem:xx:area-one')).toEqual({ r1: 'activates', r2: 'none' })
    // Regulerer et av stoffene i r1 (alfastoff) trinnet r2, virker iksstoff på r2 gjennom r1.
    const files = {
      ...FIXTURE,
      'content/reactions.yaml': FIXTURE['content/reactions.yaml'].replace(
        '    - { by: yy, effect: inhibits, mechanism: allosteric, note: Bremser når det er nok. }',
        [
          '    - { by: yy, effect: inhibits, mechanism: allosteric, note: Bremser når det er nok. }',
          '    - { by: aa, effect: activates, mechanism: allosteric, note: Foroverkobling. }',
        ].join('\n'),
      ),
    }
    expect(build(files).rowsOf('regitem:xx:area-one')).toEqual({ r1: 'activates' })
  })
})

/* ---------- Knutepunkter ---------- */

describe('knutepunkter', () => {
  test('fikstur: innganger, utganger og en forgrening som ikke er dekket', () => {
    const { graph, index } = fixture()
    const [hub, ...rest] = generateHubItems(graph, index)
    expect(rest).toEqual([])
    expect(hub.key).toBe('hub:bb')
    // r1 og r6 lager betastoff med hvert sitt enzym, i hver sin vei. r2 går begge veier i
    // hver sin vei. Baklengs står r2 i sideveien sammen med r6, og de to er én inngang.
    expect(hub.entries.map((entry) => entry.key)).toEqual([
      'in:r1',
      'in:r6',
      'out:r2',
      'branch:later',
    ])
    const side = hub.entries.find((entry) => entry.key === 'in:r6')
    expect(side?.enzymes.map((enzyme) => enzyme.id)).toEqual(['r6-enzyme', 'r2-enzyme'])
    expect(side && hubOthersText(side)).toBe('alfastoff eller gammastoff')
    const out = hub.entries.find((entry) => entry.key === 'out:r2')
    expect(out?.others.map((other) => other.id)).toEqual(['cc'])
    expect(out?.pathways.map((pathway) => pathway.id)).toEqual(['main-way'])
    expect(hub.week).toBe(13)
    expect(hub.areaIds).toEqual(['area-one', 'area-two'])
    // Til og med moduluke 13 faller trinnene fra det andre området bort.
    expect(hubEntriesUpTo(hub, 13).map((entry) => entry.key)).toEqual([
      'in:r1',
      'out:r2',
      'branch:later',
    ])
    expect(hubEntriesUpTo(hub, null)).toBe(hub.entries)
  })

  const { graph } = loadGraph()
  const catalog = loadCatalog()

  test('ekte innhold: samme oppgaver hver gang, uten duplikater', () => {
    const again = generateHubItems(graph, catalog.index)
    expect(again.map((hub) => [hub.key, hub.entries.map((entry) => entry.key)])).toEqual(
      catalog.hubs.map((hub) => [hub.key, hub.entries.map((entry) => entry.key)]),
    )
    for (const hub of catalog.hubs) {
      expect(hub.metabolite.hub, hub.key).toBe(true)
      expect(hub.entries.length, hub.key).toBeGreaterThanOrEqual(MIN_HUB_ENTRIES)
      const keys = hub.entries.map((entry) => entry.key)
      expect(new Set(keys).size, hub.key).toBe(keys.length)
      const shown = hub.entries.map(
        (entry) =>
          `${entry.direction}|${entry.enzyme?.id ?? entry.pathways[0]?.id}|${entry.others.map((other) => other.id).join('+')}`,
      )
      expect(new Set(shown).size, hub.key).toBe(shown.length)
    }
  })

  test('ekte innhold: hver inngang og utgang er et trinn i en av veiene som er oppgitt', () => {
    for (const hub of catalog.hubs) {
      for (const entry of hub.entries) {
        if (entry.direction === 'branch') {
          expect(hub.metabolite.junctions.map((junction) => junction.pathway)).toContain(
            entry.pathways[0].id,
          )
          continue
        }
        expect(entry.pathways.length, entry.key).toBeGreaterThan(0)
        for (const pathway of entry.pathways) {
          expect(hasContent(pathway), pathway.id).toBe(true)
          // Stoffet er hovedstoff i trinnet, eller sidesubstrat i en inngang eller utgang
          // som er merket slik (`side`).
          const role = entry.side ? 'co' : 'main'
          const fits = pathwaySteps(graph, pathway.id).some((step) => {
            if (!entry.enzymes.some((enzyme) => enzyme.id === step.enzyme?.id)) return false
            const substrates = substratesOf(step.reaction, step.step.dir, role).map((p) => p.m)
            const products = productsOf(step.reaction, step.step.dir, role).map((p) => p.m)
            return entry.direction === 'out'
              ? substrates.includes(hub.metabolite.id) && !products.includes(hub.metabolite.id)
              : products.includes(hub.metabolite.id) && !substrates.includes(hub.metabolite.id)
          })
          expect(fits, `${entry.key} i ${pathway.id}`).toBe(true)
        }
      }
    }
  })

  test('ekte innhold: knutepunktene eksamen spør om, med fasit skrevet for hånd', () => {
    const ways = (id: string): string[] =>
      (catalog.hubs.find((hub) => hub.key === `hub:${id}`)?.entries ?? []).map(
        (entry) =>
          `${entry.direction}:${entry.others.map((other) => other.id).join('+')}:${entry.enzyme?.id ?? ''}`,
      )
    expect(catalog.hubs.map((hub) => hub.metabolite.id)).toEqual(
      expect.arrayContaining([
        'glucose-6-phosphate',
        'pyruvate',
        'acetyl-coa',
        'oxaloacetate',
        'alpha-ketoglutarate',
      ]),
    )
    expect(ways('glucose-6-phosphate')).toEqual(
      expect.arrayContaining([
        'in:glucose:hexokinase-enzyme',
        'out:fructose-6-phosphate:phosphoglucose-isomerase-enzyme',
        'out:glucose:glucose-6-phosphatase-enzyme',
        'out:glucose-1-phosphate:phosphoglucomutase-enzyme',
      ]),
    )
    expect(ways('pyruvate')).toEqual(
      expect.arrayContaining([
        'in:phosphoenolpyruvate:pyruvate-kinase-enzyme',
        'out:acetyl-coa:pyruvate-dehydrogenase-enzyme',
        'out:oxaloacetate:pyruvate-carboxylase-enzyme',
        'out:lactate:lactate-dehydrogenase-enzyme',
        'in:lactate:lactate-dehydrogenase-enzyme',
      ]),
    )
    expect(ways('acetyl-coa')).toEqual(
      expect.arrayContaining([
        'in:pyruvate:pyruvate-dehydrogenase-enzyme',
        'out:citrate:citrate-synthase-enzyme',
      ]),
    )
  })

  test('funn: forgreninger til veier som ikke er lagt inn, teller ikke i poengene', () => {
    const { graph: small, index } = fixture()
    const [hub] = generateHubItems(small, index)
    // «later» er bare planlagt: den vises, men kan ikke kreves.
    expect(hub.entries.find((entry) => entry.key === 'branch:later')?.counts).toBe(false)
    expect(scoredHubEntries(hub.entries).map((entry) => entry.key)).toEqual([
      'in:r1',
      'in:r6',
      'out:r2',
    ])
    for (const item of catalog.hubs) {
      for (const entry of item.entries) {
        const planned = entry.direction === 'branch' && !hasContent(entry.pathways[0])
        expect(entry.counts, `${item.key} ${entry.key}`).toBe(!planned)
      }
      // Det er alltid noe å krysse av.
      expect(scoredHubEntries(item.entries).length, item.key).toBeGreaterThanOrEqual(2)
    }
    const g6p = catalog.hubs.find((item) => item.key === 'hub:glucose-6-phosphate')
    expect(
      scoredHubEntries(g6p?.entries ?? []).some((entry) => entry.key.includes('galactose')),
    ).toBe(false)
  })

  test('funn: et knutepunkt som er sidesubstrat i et trinn, får trinnet i fasiten', () => {
    // α-Ketoglutarat og glutamat er sidesubstrater i transamineringene. Eksamen regner
    // aspartataminotransferase som en av reaksjonene som gir α-ketoglutarat.
    const lines = (id: string): string[] =>
      (catalog.hubs.find((hub) => hub.key === `hub:${id}`)?.entries ?? []).map(
        (entry) =>
          `${entry.direction}:${entry.others.map((other) => other.id).join('+')}:${entry.enzymes
            .map((enzyme) => enzyme.id.replace(/-enzyme$/, ''))
            .join('+')}`,
      )
    expect(lines('alpha-ketoglutarate')).toEqual([
      'in:glutamate:alanine-aminotransferase+aspartate-aminotransferase-mitochondrial',
      'in:glutamate:glutamate-dehydrogenase',
      'in:isocitrate:isocitrate-dehydrogenase',
      'out:succinyl-coa:alpha-ketoglutarate-dehydrogenase',
      'out:glutamate:alanine-aminotransferase+aspartate-aminotransferase-mitochondrial+aspartate-aminotransferase-cytosolic',
    ])
    const akg = catalog.hubs.find((hub) => hub.key === 'hub:alpha-ketoglutarate')
    const side = akg?.entries.filter((entry) => entry.side) ?? []
    expect(side.map((entry) => entry.key)).toEqual(['in:co:glutamate', 'out:co:glutamate'])
    for (const entry of side) expect(entry.counts, entry.key).toBe(true)
    // Transamineringene i malat-aspartat-skyttelen og i glukoneogenese fra alanin er
    // forelest i moduluke 14, så knutepunktet kan øves derfra, med enzymene fra de veiene.
    const upto14 = hubEntriesUpTo(akg!, 14)
    expect(upto14.map((entry) => entry.key)).toEqual([
      'in:co:glutamate',
      'in:isocitrate-dehydrogenase',
      'out:alpha-ketoglutarate-dehydrogenase',
      'out:co:glutamate',
    ])
    expect(hubEnzymesText(upto14[0], catalog.index, 14)).toBe(
      'mitokondriell aspartataminotransferase',
    )
    expect(hubEnzymesText(upto14[0], catalog.index, null)).toBe(
      'alaninaminotransferase eller mitokondriell aspartataminotransferase',
    )
    expect(hubEntriesUpTo(akg!, 13).map((entry) => entry.key)).toEqual([
      'in:isocitrate-dehydrogenase',
      'out:alpha-ketoglutarate-dehydrogenase',
    ])
    // Et sidesubstrat som bare blir til en bærer (acetyl-CoA → koenzym A i
    // HMG-CoA-syntasen), er ikke en vei ut av knutepunktet.
    expect(lines('acetyl-coa').some((line) => line.includes('hmg-coa-synthase'))).toBe(false)
    expect(lines('acetyl-coa').some((line) => line.includes(':coa:'))).toBe(false)
    // Suksinyl-CoA gir fra seg koenzym A til acetoacetat og blir til suksinat.
    expect(lines('succinyl-coa')).toContain('out:succinate:beta-ketoacyl-coa-transferase')

    // Fikstur: betastoff er sidesubstrat i r9 og blir til alfastoff (et hovedstoff), og i
    // r10 til iksstoff (ikke et hovedstoff). Bare r9 er en vei ut.
    const co = (id: string, partner: string): string =>
      [
        `- id: ${id}`,
        `  name: { nb: trinn ${id}, en: step ${id} }`,
        `  enzyme: ${id}-enzyme`,
        '  compartment: room',
        '  participants:',
        '    - { m: cc, side: in, role: main }',
        '    - { m: bb, side: in, role: co }',
        '    - { m: dd, side: out, role: main }',
        `    - { m: ${partner}, side: out, role: co }`,
        '  reversible: false',
        '  core: { oneLiner: Et sidesubstrat brukes. }',
        `  ${review}`,
      ].join('\n')
    const files: RawFiles = {
      ...FIXTURE,
      'content/enzymes.yaml': [
        FIXTURE['content/enzymes.yaml'],
        ...['r9', 'r10'].map((id) =>
          [
            `- id: ${id}-enzyme`,
            `  name: { nb: enzym ${id}, en: enzyme ${id} }`,
            '  kind: enzyme',
            `  ${review}`,
          ].join('\n'),
        ),
      ].join('\n'),
      'content/reactions.yaml': [
        FIXTURE['content/reactions.yaml'],
        co('r9', 'aa'),
        co('r10', 'xx'),
      ].join('\n'),
      'content/pathways.yaml': FIXTURE['content/pathways.yaml'].replace(
        'steps: [{ reaction: r5 }',
        'steps: [{ reaction: r9 }, { reaction: r10 }, { reaction: r5 }',
      ),
    }
    const built = buildFromFiles(files)
    const quiz = parseQuiz({ 'content/questions/areas.yaml': AREAS }, built.graph)
    const [hub] = generateHubItems(built.graph, buildAreaIndex(built.graph, quiz.content.areas))
    expect(hub.entries.map((entry) => entry.key)).toEqual([
      'in:r1',
      'in:r6',
      'out:co:aa',
      'out:r2',
      'branch:later',
    ])
    const out = hub.entries.find((entry) => entry.key === 'out:co:aa')
    expect(out?.enzymes.map((enzyme) => enzyme.id)).toEqual(['r9-enzyme'])
    expect(out?.side).toBe(true)
  })

  test('funn: to trinn inn i nøyaktig samme veier er én inngang eller utgang', () => {
    const entries = (id: string) =>
      catalog.hubs.find((hub) => hub.key === `hub:${id}`)?.entries ?? []
    // Acetyl-CoA går til fettsyresyntesen både som malonyl-CoA og som startenhet i
    // fettsyresyntasen. Den som svarer «fettsyresyntese via malonyl-CoA», har svart.
    const synthesis = entries('acetyl-coa').filter((entry) =>
      entry.pathways.some((pathway) => pathway.id === 'fatty-acid-synthesis'),
    )
    expect(synthesis.map((entry) => entry.key)).toEqual([
      'in:atp-citrate-lyase',
      'out:acetyl-coa-carboxylase',
    ])
    expect(synthesis[1].enzymes.map((enzyme) => enzyme.id)).toEqual([
      'acetyl-coa-carboxylase-enzyme',
      'fatty-acid-synthase-enzyme',
    ])
    expect(hubOthersText(synthesis[1])).toBe('malonyl-CoA eller acyl-ACP')
    // Serin og treonin gir begge ammonium ved direkte deaminering.
    const direct = entries('ammonium').filter((entry) =>
      entry.pathways.some((pathway) => pathway.id === 'direct-deamination'),
    )
    expect(direct).toHaveLength(1)
    expect(hubOthersText(direct[0])).toBe('serin eller treonin')
    // To substrater i samme trinn står fortsatt med pluss.
    const citrate = entries('citrate').find((entry) => entry.key === 'in:citrate-synthase')
    expect(citrate && hubOthersText(citrate)).toBe('acetyl-CoA + oksaloacetat')
    // Ingen oppgave har to linjer i samme retning med nøyaktig de samme veiene.
    for (const hub of catalog.hubs) {
      const seen = new Set<string>()
      for (const entry of hub.entries) {
        if (entry.direction === 'branch') continue
        const key = `${entry.direction}|${entry.pathways
          .map((pathway) => pathway.id)
          .sort()
          .join(',')}`
        expect(seen.has(key), `${hub.key} ${entry.key}`).toBe(false)
        seen.add(key)
      }
    }
  })

  test('funn: med pensumfilter nevner fasiten bare veier som er i pensum', () => {
    const entry = (hubId: string, key: string) =>
      catalog.hubs.find((item) => item.key === `hub:${hubId}`)?.entries.find((e) => e.key === key)
    const hexokinase = entry('glucose-6-phosphate', 'in:hexokinase')
    expect(hexokinase && hubPathwaysText(hexokinase, catalog.index, 13)).toBe(
      'glykolysen (og 1 beslektet vei)',
    )
    expect(hexokinase && hubPathwaysText(hexokinase, catalog.index, 14)).toBe(
      'glykolysen (og 1 beslektet vei) og Cori-syklusen',
    )
    expect(hexokinase && hubPathwaysText(hexokinase, catalog.index, 15)).toBe(
      'glykolysen (og 1 beslektet vei), Cori-syklusen og glukose-alanin-syklusen',
    )
    const malate = entry('oxaloacetate', 'in:malate-dehydrogenase')
    expect(malate && hubPathwaysText(malate, catalog.index, 13)).toBe('sitronsyresyklusen')
    // Hver linje som vises med et pensumfilter, nevner minst én vei, og ingen fra senere.
    for (const hub of catalog.hubs) {
      for (const upto of [13, 14, 15]) {
        for (const line of hubEntriesUpTo(hub, upto)) {
          if (line.direction === 'branch') continue
          const text = hubPathwaysText(line, catalog.index, upto)
          expect(text.length, `${hub.key} ${line.key}`).toBeGreaterThan(0)
          for (const pathway of line.pathways) {
            const week = catalog.index.weekOfPathway.get(pathway.id)
            if (week !== undefined && week > upto && !text.includes('beslektet')) {
              expect(text, `${hub.key} ${line.key}`).not.toContain(pathway.name.nb)
            }
          }
          expect(hubEnzymesText(line, catalog.index, upto).length).toBeGreaterThan(0)
        }
      }
    }
  })

  test('funn: glykogen står ikke som «ikke lagt inn» når glykogenveiene er med', () => {
    const g6p = catalog.hubs.find((item) => item.key === 'hub:glucose-6-phosphate')
    const extras = (g6p?.entries ?? []).filter((entry) => !entry.counts)
    expect(extras.map((entry) => entry.key)).toEqual(['branch:galactose-metabolism'])
    const scored = scoredHubEntries(g6p?.entries ?? []).flatMap((entry) =>
      entry.pathways.map((pathway) => pathway.id),
    )
    expect(scored).toContain('glycogenesis')
    expect(scored).toContain('glycogenolysis')
  })

  test('funn: veiene skrives som hovedveien i hvert område, ikke som alle variantene', () => {
    const entry = (hubId: string, key: string) =>
      catalog.hubs.find((item) => item.key === `hub:${hubId}`)?.entries.find((e) => e.key === key)
    // Glukose-alanin-syklusen går gjennom glykolysen i muskelen og glukoneogenesen i
    // leveren, og bruker derfor både heksokinase og glukose-6-fosfatase.
    const out = entry('glucose-6-phosphate', 'out:glucose-6-phosphatase')
    expect(out && hubPathwaysText(out, catalog.index)).toBe(
      'glukoneogenesen (og 4 beslektede veier), glykogenolysen i lever og glukose-alanin-syklusen',
    )
    const inn = entry('glucose-6-phosphate', 'in:hexokinase')
    expect(inn && hubPathwaysText(inn, catalog.index)).toBe(
      'glykolysen (og 1 beslektet vei), Cori-syklusen og glukose-alanin-syklusen',
    )
    // Pentosefosfatveien står som hovedveien, ikke som fasen trinnet også hører til.
    const ppp = entry('glucose-6-phosphate', 'out:glucose-6-phosphate-dehydrogenase')
    expect(ppp && hubPathwaysText(ppp, catalog.index)).toBe(
      'pentosefosfatveien (og 1 beslektet vei)',
    )
    const single = entry('pyruvate', 'out:pyruvate-dehydrogenase')
    expect(single && hubPathwaysText(single, catalog.index)).toBe(
      'oksidativ dekarboksylering av pyruvat',
    )
  })
})

/* ---------- Kort ---------- */

describe('kort', () => {
  const byId = (cards: readonly Card[]): Map<string, Card> =>
    new Map(cards.map((card) => [card.id, card]))

  test('fikstur: entydighet', () => {
    const { graph, index } = fixture()
    const cards = byId(generateCards(graph, index))
    // r1 og r6: samme ligning, ulikt enzym, samme rom. Ingen av dem får «hvilket enzym».
    expect(cards.has('card:enzyme-of:r1')).toBe(false)
    expect(cards.has('card:enzyme-of:r6')).toBe(false)
    // r7 og r8: samme ligning i hvert sitt rom. Rommet står i spørsmålet.
    expect(cards.get('card:enzyme-of:r7')?.context).toContain('I rommet')
    expect(cards.get('card:enzyme-of:r8')?.context).toContain('I loftet')
    expect(cards.get('card:enzyme-of:r7')?.back).toEqual(['enzym r7 (enzyme r7)'])
    // Motsatt vei er entydig: hvert enzym har én reaksjon.
    expect(cards.get('card:reaction-of:r1')?.back[0]).toBe('alfastoff → betastoff')
    expect(cards.get('card:reaction-of:r2')?.back[0]).toBe('betastoff ⇌ gammastoff')
  })

  test('fikstur: nøkkeltrinn, kofaktorer og regulering', () => {
    const { graph, index } = fixture()
    const cards = byId(generateCards(graph, index))
    expect(cards.get('card:rate-limiting:main-way')?.back).toEqual([
      'enzym r1 (enzyme r1): alfastoff → betastoff',
    ])
    expect(cards.get('card:irreversible:main-way')?.back).toEqual([
      'enzym r1 (enzyme r1): alfastoff → betastoff',
      'enzym r3 (enzyme r3): gammastoff → deltastoff',
    ])
    expect(cards.get('card:cofactors:r2-enzyme')?.back).toEqual([
      'hjelper (helper) – koenzym, fra vitamin B1',
    ])
    expect(cards.get('card:vitamin:helper')?.back[0]).toBe('Vitamin B1')
    expect(cards.get('card:regulators:r1')?.back).toEqual([
      'Aktiveres av: iksstoff',
      'Hemmes av: hormonet (kovalent modifisering; lever), ladet',
    ])
    expect(cards.get('card:compartment-pathway:side-way')?.back).toEqual(['Rommet og loftet'])
    // Bare i veien som går gjennom flere rom, spørres det om hvor enzymet sitter.
    expect(cards.get('card:compartment-enzyme:r8-enzyme')?.back).toEqual(['Loftet'])
    expect(cards.has('card:compartment-enzyme:r1-enzyme')).toBe(false)
  })

  const { graph } = loadGraph()
  const catalog = loadCatalog()
  const cards = catalog.cards

  test('ekte innhold: deterministisk, med unike id-er', () => {
    expect(cards.length).toBeGreaterThan(100)
    const again = generateCards(graph, catalog.index)
    expect(again.map((card) => [card.id, card.front, card.back])).toEqual(
      cards.map((card) => [card.id, card.front, card.back]),
    )
    const ids = cards.map((card) => card.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const card of cards) {
      expect(card.id).toMatch(/^card:[a-z-]+:[a-z0-9-]+$/)
      expect(card.back.length, card.id).toBeGreaterThan(0)
      expect(card.front.endsWith('?'), card.id).toBe(true)
      if (card.reactionId) expect(graph.reactions.has(card.reactionId), card.id).toBe(true)
      if (card.pathwayId) expect(graph.pathways.has(card.pathwayId), card.id).toBe(true)
    }
  })

  test('ekte innhold: samme spørsmål har aldri to ulike svar', () => {
    const answers = new Map<string, string>()
    for (const card of cards) {
      const asked = `${card.front}|${card.context ?? ''}`
      const answer = card.back.join(' / ')
      const previous = answers.get(asked)
      expect(previous === undefined || previous === answer, `${card.id}: ${asked}`).toBe(true)
      answers.set(asked, answer)
    }
  })

  test('ekte innhold: «hvilket enzym» har ett svar, og det er reaksjonens enzym', () => {
    const asked = cards.filter((card) => card.kind === 'enzyme-of')
    expect(asked.length).toBeGreaterThan(30)
    for (const card of asked) {
      const reaction = card.reactionId ? graph.reactions.get(card.reactionId) : undefined
      const enzyme = reaction?.enzyme ? graph.enzymes.get(reaction.enzyme) : undefined
      expect(enzyme, card.id).toBeDefined()
      expect(card.back[0], card.id).toContain(enzyme?.name.nb)
      // Ingen annen reaksjon med annet enzym har samme ligning i samme kompartment.
      const equation = reaction ? equationText(graph, reaction) : null
      for (const other of graph.reactions.values()) {
        if (!reaction || other.id === reaction.id || other.enzyme === reaction.enzyme) continue
        if (other.compartment !== reaction.compartment) continue
        if (!catalog.index.ofReaction.has(other.id)) continue
        expect(equation === null || equationText(graph, other) !== equation, card.id).toBe(true)
      }
    }
  })

  test('ekte innhold: substratnivåfosforylering gjelder bare trinn som går forover', () => {
    for (const card of cards.filter((entry) => entry.kind === 'phosphorylation')) {
      const steps = pathwaySteps(graph, card.pathwayId ?? '').filter(
        (step) =>
          step.step.dir === 'forward' &&
          step.reaction.flags.includes('substrate-level-phosphorylation'),
      )
      expect(card.back.length, card.id).toBe(new Set(steps.map((step) => step.reaction.id)).size)
    }
    // Glukoneogenesen kjører fosfoglyseratkinase baklengs og bruker ATP der.
    expect(cards.some((card) => card.id === 'card:phosphorylation:gluconeogenesis')).toBe(false)
    expect(cards.some((card) => card.id === 'card:phosphorylation:glycolysis')).toBe(true)
  })

  const cardById = new Map(cards.map((card) => [card.id, card]))
  const backOf = (id: string): string => (cardById.get(id)?.back ?? []).join(' / ')

  test('funn: «irreversible trinn» bare for veier med et hastighetsbegrensende trinn', () => {
    const ids = cards.filter((card) => card.kind === 'irreversible').map((card) => card.id)
    expect([...ids].sort()).toEqual([
      'card:irreversible:gluconeogenesis',
      'card:irreversible:glycogenesis',
      'card:irreversible:glycogenolysis',
      'card:irreversible:glycolysis',
      // Forelesningen kaller fase 1 irreversibel (s. 8). Kortet har et tillegg om figuren.
      'card:irreversible:pentose-phosphate-pathway',
      'card:irreversible:tca-cycle',
    ])
    expect(cardById.get('card:irreversible:pentose-phosphate-pathway')?.back).toEqual([
      'glukose-6-fosfat-dehydrogenase (glucose 6-phosphate dehydrogenase, G6PD): glukose-6-fosfat → 6-fosfoglukonolakton',
      'laktonase (lactonase): 6-fosfoglukonolakton → 6-fosfoglukonat',
      '6-fosfoglukonat-dehydrogenase (6-phosphogluconate dehydrogenase): 6-fosfoglukonat → ribulose-5-fosfat',
      expect.stringContaining('fase 1 irreversibel (s. 8)'),
    ])
    // Transport over en membran er ikke et «irreversibelt trinn» i veien.
    for (const card of cards.filter((entry) => entry.kind === 'irreversible')) {
      const transport = pathwaySteps(graph, card.pathwayId ?? '').filter((step) =>
        step.reaction.flags.includes('transport'),
      )
      for (const step of transport) {
        expect(step.enzyme && backOf(card.id), card.id).not.toContain(step.enzyme?.name.nb)
      }
    }
    // Forelesningen regner fire enzymer i de tre omveiene, også PEP-karboksykinase.
    expect(backOf('card:irreversible:gluconeogenesis')).toContain('PEP-karboksykinase')
  })

  test('funn: isoenzymer står på baksiden, så «glukokinase» er et godkjent svar', () => {
    expect(backOf('card:enzyme-of:hexokinase')).toContain('glukokinase')
    expect(backOf('card:enzyme-of:hexokinase')).toContain('heksokinase I–III')
    expect(backOf('card:irreversible:glycolysis')).toContain('glukokinase')
    // Et enzym uten isoenzymer har bare navnet.
    expect(cardById.get('card:enzyme-of:pfk1')?.back).toHaveLength(1)
  })

  test('funn: «hvor foregår veien» svarer med stedet, ikke med alt veien berører', () => {
    for (const id of ['oxphos', 'atp-synthesis']) {
      const back = cardById.get(`card:compartment-pathway:${id}`)?.back ?? []
      expect(back[0], id).toBe('Indre mitokondriemembran')
      expect(back[1], id).toMatch(/^Stoffene hentes fra og leveres til: /)
    }
    // En transport over to membraner har ikke ett sted.
    expect(cardById.has('card:compartment-pathway:carnitine-shuttle')).toBe(false)
    // En membran som bare krysses, er ikke stedet reaksjonene skjer.
    expect(cardById.get('card:compartment-pathway:pyruvate-oxidation')?.back).toEqual([
      'Mitokondriematriks',
    ])
    expect(cardById.get('card:compartment-pathway:tca-cycle')?.back).toEqual(['Mitokondriematriks'])
    expect(backOf('card:compartment-pathway:gluconeogenesis')).not.toContain('membran')
    // Aktiveringen av fettsyrer regnes som et trinn i cytosol (forelesning og sensorveiledning).
    expect(backOf('card:compartment-enzyme:acyl-coa-synthetase-enzyme')).toContain('cytosol')
  })

  test('funn: to kort har aldri samme forside og samme bakside', () => {
    const seen = new Map<string, string>()
    for (const card of cards) {
      const key = `${card.front}|${card.back.join(' / ')}`
      expect(seen.get(key), `${card.id} er lik ${seen.get(key)}`).toBeUndefined()
      seen.set(key, card.id)
    }
    const pepck = cards.filter(
      (card) => card.kind === 'enzyme-of' && card.back[0].includes('karboksykinase'),
    )
    expect(pepck).toHaveLength(1)
  })

  test('funn: vitaminkortene', () => {
    // NAD⁺ og NADH er samme kofaktor (et par i innholdet) og får ett kort.
    expect(cardById.has('card:vitamin:nadh')).toBe(false)
    expect(backOf('card:vitamin:nad')).toContain('laktatdehydrogenase')
    expect(backOf('card:vitamin:nad')).toContain('Vitamin B3')
    // Biotin er selv vitaminet, så spørsmålet kan ikke være «laget av».
    expect(cardById.get('card:vitamin:biotin')?.front).toBe(
      'Hvilket vitamin trengs for kofaktoren biotin?',
    )
  })

  test('funn: regulatorkortene sier hvordan en indirekte virkning går', () => {
    for (const id of ['complex-i', 'complex-iii', 'complex-iv', 'atp-synthase']) {
      expect(backOf(`card:regulators:${id}`), id).toContain('ADP (respirasjonskontroll)')
    }
    expect(backOf('card:regulators:complex-i')).toContain('ATP-syntasen')
    expect(backOf('card:regulators:cpt1')).toContain('AMP (indirekte')
    expect(backOf('card:regulators:cpt1')).toContain('acetyl-CoA-karboksylase')
    expect(backOf('card:regulators:glycogen-synthase')).toContain('(kovalent modifisering')
    // En direkte, allosterisk virkning står som før, uten tillegg.
    expect(backOf('card:regulators:cpt1')).toContain('Hemmes av: malonyl-CoA')
  })

  test('funn: tilleggene i områdefilen står nederst på kortet de peker på', () => {
    let notes = 0
    for (const area of catalog.index.areas) {
      for (const entry of area.cardNotes) {
        notes += 1
        const card = cardById.get(entry.card)
        expect(card, entry.card).toBeDefined()
        expect(card?.area.id, entry.card).toBe(area.id)
        expect(card?.back.at(-1), entry.card).toBe(entry.note)
      }
    }
    expect(notes).toBeGreaterThanOrEqual(3)
    // Eksamen har spurt etter tre hastighetsbestemmende trinn i sitronsyresyklusen.
    const tca = backOf('card:rate-limiting:tca-cycle')
    expect(tca).toContain('isositratdehydrogenase')
    expect(tca).toContain('sitratsyntase')
    expect(tca).toContain('α-ketoglutaratdehydrogenase')
  })

  test('funn: kort områdefilen utelater, lages ikke, og hvert av dem ville ellers blitt laget', () => {
    // Uten `omitCards` lages kortene. Slik oppdages en innføring som peker på et kort som
    // ikke finnes lenger.
    const { content } = loadQuiz()
    const all = generateCards(
      graph,
      buildAreaIndex(
        graph,
        content.areas.map((area) => ({ ...area, omitCards: [] })),
      ),
    )
    const allById = new Map(all.map((card) => [card.id, card]))
    const omitted = catalog.index.areas.flatMap((area) =>
      area.omitCards.map((entry) => ({ area, entry })),
    )
    expect(omitted.map(({ entry }) => entry.card).sort()).toEqual([
      // Forelesningen oppgir ikke kompartment for disse enzymene (se testen under).
      'card:compartment-enzyme:glutaminase-enzyme',
      'card:compartment-enzyme:glutamine-synthetase-enzyme',
      'card:compartment-enzyme:isopentenyl-pyrophosphate-isomerase-enzyme',
      'card:compartment-enzyme:lanosterol-to-cholesterol-enzyme',
      'card:compartment-enzyme:mevalonate-kinases-enzyme',
      'card:compartment-enzyme:prenyltransferase-enzyme',
      'card:compartment-enzyme:pyrophosphomevalonate-decarboxylase-enzyme',
      'card:compartment-enzyme:squalene-monooxygenase-enzyme',
      'card:compartment-enzyme:squalene-synthase-enzyme',
      // Veier der «hvor i cellen» ikke har et svar forelesningen gir.
      'card:compartment-pathway:bile-acid-synthesis',
      'card:compartment-pathway:dietary-cholesterol-uptake',
      'card:compartment-pathway:direct-deamination',
      'card:compartment-pathway:glucose-alanine-cycle',
      'card:compartment-pathway:glutamine-nitrogen-transport',
      // Membrantransport skjer i alle membraner, ikke bare i plasmamembranen.
      'card:compartment-pathway:membrane-transport',
      // Delreaksjonene i fettsyresyntasen er læreboktillegg.
      'card:enzyme-of:fatty-acid-synthase-elongation',
      'card:enzyme-of:fatty-acid-synthase-priming',
      'card:enzyme-of:fatty-acid-synthase-release',
      'card:irreversible:cholesterol-synthesis',
      'card:irreversible:fatty-acid-synthesis',
      'card:irreversible:urea-cycle',
    ])
    for (const { area, entry } of omitted) {
      expect(cardById.has(entry.card), entry.card).toBe(false)
      expect(allById.get(entry.card)?.area.id, entry.card).toBe(area.id)
      expect(entry.reason.length, entry.card).toBeGreaterThan(20)
    }
    expect(all.length - cards.length).toBe(omitted.length)
  })

  test('funn: «hvor i cellen foregår veien» teller bare rommene der et trinn skjer', () => {
    // Fettsyresyntesen oppgir matriks fordi sitrat hentes derfra, men alle trinnene som
    // ikke er transport, går i cytosol. Eksamen spør nettopp om cytosol mot matriks.
    expect(graph.pathways.get('fatty-acid-synthesis')?.compartments).toContain('matrix')
    expect(cardById.get('card:compartment-pathway:fatty-acid-synthesis')?.back).toEqual(['Cytosol'])
    // Veier som virkelig går i to rom, sier fortsatt begge.
    expect(cardById.get('card:compartment-pathway:urea-cycle')?.back).toEqual([
      'Mitokondriematriks og cytosol',
    ])
    expect(backOf('card:compartment-pathway:gluconeogenesis')).toContain('Mitokondriematriks')
    // Fikstur: sideveien henter stoff fra kjelleren med et transporttrinn. Kjelleren er
    // ikke et sted veien foregår.
    const files: RawFiles = {
      ...FIXTURE,
      'content/compartments.yaml': [
        FIXTURE['content/compartments.yaml'],
        '- { id: cellar, name: { nb: kjelleren, en: the cellar }, kind: space }',
        '- { id: hatch, name: { nb: luken, en: the hatch }, kind: membrane }',
      ].join('\n'),
      'content/enzymes.yaml': [
        FIXTURE['content/enzymes.yaml'],
        '- id: r9-enzyme',
        '  name: { nb: bærer r9, en: carrier r9 }',
        '  kind: transporter',
        `  ${review}`,
      ].join('\n'),
      'content/reactions.yaml': [
        FIXTURE['content/reactions.yaml'],
        '- id: r9',
        '  name: { nb: frakt av alfastoff, en: transport of alpha }',
        '  enzyme: r9-enzyme',
        '  compartment: hatch',
        '  participants:',
        '    - { m: aa, side: in, role: main, at: cellar }',
        '    - { m: aa, side: out, role: main, at: room }',
        '  reversible: true',
        '  flags: [transport]',
        '  core: { oneLiner: Alfastoff fraktes opp fra kjelleren. }',
        `  ${review}`,
      ].join('\n'),
      'content/pathways.yaml': FIXTURE['content/pathways.yaml']
        .replace('compartments: [room, attic]', 'compartments: [cellar, hatch, room, attic]')
        .replace('steps: [{ reaction: r5 }', 'steps: [{ reaction: r9 }, { reaction: r5 }'),
    }
    const built = buildFromFiles(files)
    // Transporttrinnet gir ingen nye feil i fiksturen.
    expect(built.problems.map(formatProblem)).toEqual(
      buildFromFiles(FIXTURE).problems.map(formatProblem),
    )
    expect(built.graph.pathways.get('side-way')?.compartments).toContain('cellar')
    const quiz = parseQuiz({ 'content/questions/areas.yaml': AREAS }, built.graph)
    const made = byId(generateCards(built.graph, buildAreaIndex(built.graph, quiz.content.areas)))
    expect(made.get('card:compartment-pathway:side-way')?.back).toEqual(['Rommet og loftet'])
  })

  test('funn: kort som spør om et sted forelesningen ikke oppgir, er utelatt eller presisert', () => {
    // Gallesyresyntesen: pentosefosfatveien s. 20 fører den under mitokondrielle
    // P450-enzymer, mens innholdet (lærebok) setter kolesterol-7α-hydroksylase i ER.
    // Opptaket av kolesterol skjer over plasmamembranen, ikke i ER-membranen.
    for (const id of [
      'card:compartment-pathway:bile-acid-synthesis',
      'card:compartment-pathway:dietary-cholesterol-uptake',
      // Veier mellom organer: forelesningen spør om vev, ikke om kompartment.
      'card:compartment-pathway:glucose-alanine-cycle',
      'card:compartment-pathway:glutamine-nitrogen-transport',
      'card:compartment-pathway:direct-deamination',
      // Enzymer der innholdet selv sier «Ikke fra forelesning» om kompartmentet.
      'card:compartment-enzyme:glutaminase-enzyme',
      'card:compartment-enzyme:glutamine-synthetase-enzyme',
      'card:compartment-enzyme:mevalonate-kinases-enzyme',
      'card:compartment-enzyme:pyrophosphomevalonate-decarboxylase-enzyme',
      'card:compartment-enzyme:isopentenyl-pyrophosphate-isomerase-enzyme',
      'card:compartment-enzyme:prenyltransferase-enzyme',
      'card:compartment-enzyme:squalene-synthase-enzyme',
      'card:compartment-enzyme:squalene-monooxygenase-enzyme',
      'card:compartment-enzyme:lanosterol-to-cholesterol-enzyme',
    ]) {
      expect(cardById.has(id), id).toBe(false)
    }
    // Kompartmentene forelesningen oppgir, spørres det fortsatt om.
    expect(cardById.get('card:compartment-enzyme:glutamate-dehydrogenase-enzyme')?.back).toEqual([
      'Mitokondriematriks',
    ])
    expect(cardById.has('card:compartment-enzyme:carbamoyl-phosphate-synthetase-1-enzyme')).toBe(
      true,
    )
    expect(cardById.has('card:compartment-enzyme:hmg-coa-reductase-enzyme')).toBe(true)
    // Lipidsyntesen: forelesningen sier «glatt ER» (s. 4), og kortet sier det.
    for (const id of ['lipid-synthesis', 'lipid-synthesis-from-glycerol']) {
      expect(backOf(`card:compartment-pathway:${id}`), id).toContain('glatt ER')
    }
    // Hvert kompartmentkort som er igjen, er et kort der innholdet ikke selv sier at
    // kompartmentet er et tillegg. To unntak, der kortet svarer det forelesningen viser:
    // figuren på kolesterol s. 7 tegner ACAT2 ved ER, og glukose-6-fosfatase-kortet svarer
    // «ER-lumen», som er forelesningens ord (notatet gjelder membranen).
    const lectured = new Set([
      'card:compartment-enzyme:acat-enzyme',
      'card:compartment-enzyme:glucose-6-phosphatase-enzyme',
    ])
    expect(cardById.get('card:compartment-enzyme:glucose-6-phosphatase-enzyme')?.back).toEqual([
      'ER-lumen',
    ])
    for (const card of cards) {
      if (card.kind !== 'compartment-enzyme' || !card.reactionId) continue
      const note = graph.reactions.get(card.reactionId)?.review.note ?? ''
      expect(
        /Ikke fra forelesning: (kompartmentet|at trinnet går i cytosol|at [^.]*sitter i ER-membranen)/.test(
          note.replace(/\s+/g, ' '),
        ) && !lectured.has(card.id),
        card.id,
      ).toBe(false)
    }
  })

  test('funn: en kofaktor forelesningen ikke nevner, er merket på kortet', () => {
    // Transketolase og TPP: forelesningen om pentosefosfatveien nevner ingen kofaktor.
    expect(cardById.get('card:cofactors:transketolase-enzyme')?.back).toEqual([
      'tiaminpyrofosfat (thiamine pyrophosphate, TPP) – koenzym, fra vitamin B1 (ikke fra forelesning)',
    ])
    expect(cardById.get('card:cofactors:transketolase-enzyme')?.week).toBe(14)
    const synthase = cardById.get('card:cofactors:fatty-acid-synthase-enzyme')?.back ?? []
    expect(synthase[0]).toBe('NADPH – kosubstrat, fra vitamin B3')
    expect(synthase[1]).toBe(
      'fosfopantetein (phosphopantetheine) – prostetisk gruppe, fra vitamin B5 (ikke fra forelesning)',
    )
    // En kofaktor forelesningen oppgir, står som før.
    expect(cardById.get('card:cofactors:glucose-6-phosphate-dehydrogenase-enzyme')?.back).toEqual([
      'NADP⁺ – koenzym, fra vitamin B3',
    ])
    // Vitaminkortet sier hvilke av brukerne som er tillegg, og lages ikke når ingen
    // forelesning nevner kofaktoren i det hele tatt.
    expect(backOf('card:vitamin:thiamine-pyrophosphate')).toContain(
      'transketolase (ikke fra forelesning)',
    )
    expect(backOf('card:vitamin:thiamine-pyrophosphate')).toContain(
      'pyruvatdehydrogenasekomplekset,',
    )
    expect(cardById.has('card:vitamin:phosphopantetheine')).toBe(false)
    // Fikstur: samme regel uten ekte biokjemi.
    const files: RawFiles = {
      ...FIXTURE,
      'content/enzymes.yaml': FIXTURE['content/enzymes.yaml'].replace(
        '{ name: { nb: hjelper, en: helper }, role: coenzyme, vitamin: B1 }',
        '{ name: { nb: hjelper, en: helper }, role: coenzyme, vitamin: B1, note: "Ikke fra forelesning: lærebokstoff." }',
      ),
    }
    const built = buildFromFiles(files)
    const quiz = parseQuiz({ 'content/questions/areas.yaml': AREAS }, built.graph)
    const made = byId(generateCards(built.graph, buildAreaIndex(built.graph, quiz.content.areas)))
    expect(made.get('card:cofactors:r2-enzyme')?.back).toEqual([
      'hjelper (helper) – koenzym, fra vitamin B1 (ikke fra forelesning)',
    ])
    expect(made.has('card:vitamin:helper')).toBe(false)
  })

  test('funn: «Brukes av» på vitaminkortene nevner bare enzymer som er i pensum', () => {
    const nadp = cardById.get('card:vitamin:nadp')
    expect(nadp?.week).toBe(14)
    expect(nadp && cardBack(nadp, null)).toEqual(nadp?.back)
    expect(backOf('card:vitamin:nadp')).toContain('HMG-CoA-reduktase')
    const early = (nadp ? cardBack(nadp, 14) : []).join(' / ')
    expect(early).toBe(
      'Vitamin B3 / Brukes av: glukose-6-fosfat-dehydrogenase og 6-fosfoglukonat-dehydrogenase',
    )
    expect((nadp ? cardBack(nadp, 15) : []).join(' / ')).toContain('HMG-CoA-reduktase')
    const nad = cardById.get('card:vitamin:nad')
    const first = (nad ? cardBack(nad, 13) : []).join(' / ')
    expect(first).toContain('laktatdehydrogenase')
    expect(first).not.toContain('glutamatdehydrogenase')
    expect(first).not.toContain('β-hydroksyacyl-CoA-dehydrogenase')
    // Tilleggene fra områdefilen står fortsatt nederst, og kort uten liste er urørt.
    for (const card of cards) {
      for (const upto of [13, 14, 15]) {
        const back = cardBack(card, upto)
        expect(back.length, card.id).toBe(card.back.length)
        if (!card.usedBy) expect(back, card.id).toBe(card.back)
        else expect(back[0], card.id).toBe(card.back[0])
      }
    }
  })

  test('funn: fettsyresyntesen er et læreboktillegg, og oppgavene om den sier det', () => {
    // Forelesningen (β-oksidasjon s. 13) viser bare at AMP-aktivert kinase hemmer
    // acetyl-CoA-karboksylase. Sitrat, acyl-CoA, insulin og glukagon er lærebokstoff.
    const lipids = catalog.index.byId.get('area-lipids')
    const contested = (lipids?.contested ?? []).filter(
      (entry) => entry.reaction === 'acetyl-coa-carboxylase',
    )
    expect(contested.map((entry) => entry.by).sort()).toEqual([
      'citrate',
      'fatty-acyl-coa',
      'glucagon',
      'insulin',
    ])
    for (const entry of contested) expect(entry.note).toMatch(/^Ikke fra forelesning: /)
    const back = cardById.get('card:regulators:acetyl-coa-carboxylase')?.back ?? []
    // Samme notat på fire rader står én gang på kortet.
    expect(back.filter((line) => line.startsWith('Ikke fra forelesning'))).toHaveLength(1)
    expect(back.join(' ')).toContain('AMP-aktivert')
    const rows = catalog.regulation
      .filter((item) => item.area.id === 'area-lipids')
      .flatMap((item) => item.rows.map((row) => ({ item, row })))
      .filter(({ row }) => row.reaction.id === 'acetyl-coa-carboxylase')
    for (const { item, row } of rows) {
      const lectured = item.regulator.id === 'amp-activated-protein-kinase'
      expect(row.contested === undefined, row.key).toBe(lectured)
      // Den som svarer «påvirkes ikke» ut fra forelesningen, får ikke feil.
      if (row.expected !== 'none') expect(scoreRow(row, 'none'), row.key).toBe(lectured ? 0 : 1)
    }
    expect(rows.length).toBeGreaterThanOrEqual(5)
    // Fettsyresyntasen er én boks i forelesningen. Delreaksjonene spørres det ikke om.
    for (const part of ['priming', 'elongation', 'release']) {
      expect(cardById.has(`card:enzyme-of:fatty-acid-synthase-${part}`), part).toBe(false)
    }
    expect(cardById.get('card:enzyme-of:acetyl-coa-carboxylase')?.week).toBe(15)
  })

  test('funn: regulering som bare gjelder ett isoenzym, står under isoenzymet', () => {
    // «Aktiveres av: glukose (bare GK; lever)» ble lest som at glukose aktiverer
    // heksokinase. Nå står hvert isoenzym for seg.
    expect(cardById.get('card:regulators:hexokinase')?.back).toEqual([
      'Bare heksokinase I–III – hemmes av: glukose-6-fosfat',
      'Bare glukokinase (GK) – aktiveres av: glukose (lever), insulin (induksjon; lever)',
      'Bare glukokinase (GK) – hemmes av: fruktose-6-fosfat (lever), glukagon (represjon; lever)',
    ])
    // Uten isoenzym på reguleringen er kortet som før.
    expect(cardById.get('card:regulators:pfk1')?.back[0]).toMatch(/^Aktiveres av: /)
  })

  test('funn: de to HMG-CoA-syntasene har hvert sitt navn', () => {
    // Kolesterol s. 9: mitokondriell HMG-CoA-syntase → ketonlegemer, cytosolisk → kolesterol.
    expect(cardById.get('card:reaction-of:hmg-coa-synthase')?.front).toBe(
      'Hvilket trinn katalyserer mitokondriell HMG-CoA-syntase (mitochondrial HMG-CoA synthase)?',
    )
    expect(cardById.get('card:reaction-of:hmg-coa-synthase-cytosolic')?.front).toContain(
      'cytosolisk HMG-CoA-syntase',
    )
    expect(allNames(graph.enzymes.get('hmg-coa-synthase-enzyme')!.name)).toContain(
      'HMG-CoA-syntase',
    )
  })

  test('funn: de hastighetsbegrensende trinnene i de nye områdene, kontrollert mot forelesningene', () => {
    const rate = (pathway: string) => cardById.get(`card:rate-limiting:${pathway}`)?.back[0]
    // Pentosefosfatveien s. 10, aminosyrer s. 18 og 23, lipider s. 14, kolesterol s. 11.
    expect(rate('pentose-phosphate-pathway')).toContain('glukose-6-fosfat-dehydrogenase')
    expect(rate('urea-cycle')).toContain('karbamylfosfatsyntetase I')
    expect(rate('lipolysis')).toContain('hormonsensitiv lipase')
    expect(rate('cholesterol-synthesis')).toContain('HMG-CoA-reduktase')
    // Fettsyresyntesen er et læreboktillegg, og kortet sier det.
    expect(rate('fatty-acid-synthesis')).toContain('acetyl-CoA-karboksylase')
    expect(backOf('card:rate-limiting:fatty-acid-synthesis')).toContain('Ikke fra forelesning')
    // Kortet står på hovedveien i området, ikke på en fase eller en variant av den.
    expect(cardById.has('card:rate-limiting:pentose-phosphate-oxidative-phase')).toBe(false)
    expect(cardById.has('card:irreversible:glucose-alanine-cycle')).toBe(false)
  })

  test('funn: kortene lages i den rekkefølgen områdene foreleses', () => {
    // Glukose-alanin-syklusen står før glukoneogenesen i innholdet og bruker de samme
    // trinnene. Glukoneogenesen skal likevel ha kortet om de irreversible trinnene sine.
    expect(cardById.get('card:irreversible:gluconeogenesis')?.area.id).toBe('area-gluconeogenesis')
    // Vitaminkortet hører til det første området som bruker kofaktoren.
    expect(cardById.get('card:vitamin:nad')?.area.id).toBe('area-glycolysis')
    expect(cardById.get('card:vitamin:thiamine-pyrophosphate')?.week).toBe(13)
    expect(cardById.get('card:vitamin:biotin')?.week).toBe(13)
  })

  test('funn: der kildene er uenige om en regulator, står det på reguleringskortet', () => {
    // NADH på isositratdehydrogenase står ikke på forelesningens figur.
    expect(backOf('card:regulators:isocitrate-dehydrogenase')).toContain('Ikke fra forelesning')
    expect(backOf('card:regulators:pfk1')).toContain('punktliste')
    for (const area of catalog.index.areas) {
      for (const entry of area.contested) {
        expect(cardById.get(`card:regulators:${entry.reaction}`)?.back, entry.reaction).toContain(
          entry.note,
        )
      }
    }
    // Samme regulator står én gang, med alle måtene den virker på.
    const synthase = backOf('card:regulators:glycogen-synthase')
    expect(synthase).toContain('insulin (kovalent modifisering og induksjon)')
    expect(synthase.match(/insulin/g)).toHaveLength(1)
  })

  test('ekte innhold: det eksamen spør om, introduseres først', () => {
    const priorities = cards.map((card) => card.priority)
    expect([...priorities].sort((a, b) => a - b)).toEqual(priorities)
    expect(cards[0].priority).toBe(0)
    expect(cards[0].area.id).toBe(catalog.index.areas[0].id)
  })
})

/* ---------- Kartquiz ---------- */

describe('kartquiz', () => {
  const { graph } = loadGraph()
  const catalog = loadCatalog()

  test('bare det som er tegnet på kartet, er med, i begge retninger', () => {
    const prompts = catalog.mapPrompts
    expect(prompts.length).toBeGreaterThan(20)
    expect(generateMapPrompts(graph, catalog.index).map((prompt) => prompt.key)).toEqual(
      prompts.map((prompt) => prompt.key),
    )
    const keys = prompts.map((prompt) => prompt.key)
    expect(new Set(keys).size).toBe(keys.length)
    for (const prompt of prompts) {
      for (const id of prompt.pathwayIds) {
        expect(graph.pathways.get(id)?.status, prompt.key).toBe('active')
      }
      if (prompt.target === 'enzyme') {
        expect(graph.enzymes.has(prompt.id), prompt.key).toBe(true)
        expect(prompt.reactionId && graph.reactions.has(prompt.reactionId), prompt.key).toBe(true)
      } else {
        expect(graph.metabolites.has(prompt.id), prompt.key).toBe(true)
      }
    }
    expect(prompts.filter((prompt) => prompt.mode === 'find').length).toBe(prompts.length / 2)
  })

  test('en runde er den samme for samme frø', () => {
    const prompts = catalog.mapPrompts
    expect(mapRound(prompts, 7).map((prompt) => prompt.key)).toEqual(
      mapRound(prompts, 7).map((prompt) => prompt.key),
    )
    expect(mapRound(prompts, 7).map((prompt) => prompt.key)).not.toEqual(
      mapRound(prompts, 8).map((prompt) => prompt.key),
    )
  })

  test('navn godtas i alle skrivemåtene innholdet har', () => {
    const name = {
      nb: 'fosfofruktokinase-1',
      en: 'phosphofructokinase-1',
      abbr: 'PFK-1',
      aliases: [],
    }
    expect(matchesName('PFK-1', name)).toBe(true)
    expect(matchesName('pfk1', name)).toBe(true)
    expect(matchesName(' Fosfofruktokinase 1 ', name)).toBe(true)
    expect(matchesName('phosphofructokinase-1', name)).toBe(true)
    expect(matchesName('fosfofruktokinase-2', name)).toBe(false)
    expect(matchesName('', name)).toBe(false)
    expect(normalizeName('α-Ketoglutarat')).toBe(normalizeName('α-ketoglutarat'))
  })
})

/* ---------- poeng ---------- */

describe('poengregning', () => {
  test('andelen avkrysset ganges med vekttallet og rundes til nærmeste halve', () => {
    expect(explainScore(4, 6, 4)).toEqual({
      ticked: 4,
      total: 6,
      needed: 6,
      fraction: 4 / 6,
      points: 2.5,
      maxPoints: 4,
    })
    expect(explainScore(0, 5, 3).points).toBe(0)
    expect(explainScore(5, 5, 3).points).toBe(3)
    expect(explainScore(1, 5, 3).points).toBe(0.5)
    expect(explainScore(2, 4, 3).points).toBe(1.5)
  })

  test('tall utenfor området klippes', () => {
    expect(explainScore(9, 5, 3).fraction).toBe(1)
    expect(explainScore(-2, 5, 3).fraction).toBe(0)
    expect(explainScore(2, 0, 3)).toMatchObject({ fraction: 0, points: 0 })
  })

  test('funn: «beskriv to» gir full uttelling for to, selv om listen har flere', () => {
    expect(explainScore(2, 4, 3, 2)).toMatchObject({ needed: 2, fraction: 1, points: 3 })
    expect(explainScore(1, 4, 3, 2)).toMatchObject({ fraction: 0.5, points: 1.5 })
    // Flere enn det som trengs, gir ikke mer enn full uttelling.
    expect(explainScore(4, 4, 3, 2)).toMatchObject({ fraction: 1, points: 3 })
    // `need` kan ikke være større enn antall stikkord.
    expect(explainScore(2, 3, 3, 9)).toMatchObject({ needed: 3, fraction: 2 / 3 })
  })

  test('funn: tillegg (bonus) teller ikke, verken som avkrysset eller i nevneren', () => {
    const question = {
      points: 3,
      keywords: [{ bonus: false }, { bonus: false }, { bonus: false }, { bonus: true }],
    }
    // De tre oppgaven spør etter, gir full uttelling uten tillegget.
    expect(questionScore(question, [0, 1, 2])).toMatchObject({ ticked: 3, total: 3, points: 3 })
    // Tillegget alene gir ingenting, og erstatter ikke et stikkord som mangler.
    expect(questionScore(question, [3])).toMatchObject({ ticked: 0, points: 0 })
    expect(questionScore(question, [0, 1, 3])).toMatchObject({ ticked: 2, fraction: 2 / 3 })
    expect(questionScore({ ...question, need: 2 }, [0, 2])).toMatchObject({ fraction: 1 })
  })

  test('funn: ekte spørsmål der sensorveiledningen ber om «minst to»', () => {
    const byId = new Map(loadQuiz().content.questions.map((entry) => [entry.id, entry]))
    const akg = byId.get('q-hub-alpha-ketoglutarate')
    expect(akg?.need).toBe(2)
    // To riktige reaksjoner gir 3 av 3 vekttall.
    expect(akg && questionScore(akg, [0, 1]).points).toBe(3)
    expect(akg && questionScore(akg, [0]).points).toBe(1.5)
    const hormone = byId.get('q-hormone-two-ways')
    expect(hormone?.need).toBe(2)
    expect(hormone?.keywords.filter((keyword) => !keyword.bonus)).toHaveLength(3)
    expect(hormone && questionScore(hormone, [0, 2]).points).toBe(3)
  })

  test('funn: et svar som dekker alt oppgaven spør etter, gir full uttelling', () => {
    for (const entry of loadQuiz().content.questions) {
      const counting = entry.keywords.flatMap((keyword, index) => (keyword.bonus ? [] : [index]))
      expect(counting.length, entry.id).toBeGreaterThanOrEqual(2)
      if (entry.need !== undefined) expect(entry.need, entry.id).toBeLessThan(counting.length)
      expect(questionScore(entry, counting).points, entry.id).toBe(entry.points)
    }
    const byId = new Map(loadQuiz().content.questions.map((entry) => [entry.id, entry]))
    // Stikkord oppgaven ikke spør etter, er tillegg.
    const bonusOf = (id: string): string[] =>
      (byId.get(id)?.keywords ?? []).filter((keyword) => keyword.bonus).map((k) => k.text)
    expect(bonusOf('q-tca-regulated-enzymes')).toHaveLength(1)
    expect(bonusOf('q-anaplerosis')).toHaveLength(2)
    expect(byId.get('q-anaplerosis')?.points).toBe(2)
    expect(bonusOf('q-malonyl-coa')).toHaveLength(2)
    expect(bonusOf('q-insulin-glycogen').join(' ')).toContain('Glukose-6-fosfat')
  })

  test('norsk tallformat', () => {
    expect(formatPoints(2.5)).toBe('2,5')
    expect(formatPoints(4)).toBe('4')
    expect(formatPercent(2 / 3)).toBe('67 %')
  })
})

/* ---------- planlegger ---------- */

describe('spredt repetisjon', () => {
  const scheduler = createFsrsScheduler()
  const now = new Date(2026, 10, 19, 10, 0, 0)

  test('et nytt kort planlegges etter vurderingen, og Lett venter lengst', () => {
    const due = Object.fromEntries(
      GRADES.map((grade) => [grade, new Date(scheduler.grade(undefined, grade, now).due)]),
    )
    expect(due.again.getTime()).toBeGreaterThan(now.getTime())
    expect(due.again.getTime()).toBeLessThanOrEqual(due.hard.getTime())
    expect(due.hard.getTime()).toBeLessThanOrEqual(due.good.getTime())
    expect(due.good.getTime()).toBeLessThan(due.easy.getTime())
    // Lett sender kortet flere dager frem.
    expect(due.easy.getTime() - now.getTime()).toBeGreaterThan(24 * 60 * 60 * 1000)
  })

  test('samme svar gir alltid samme plan', () => {
    expect(scheduler.grade(undefined, 'good', now)).toEqual(scheduler.grade(undefined, 'good', now))
    const first = scheduler.grade(undefined, 'good', now)
    const later = new Date(new Date(first.due).getTime() + 60_000)
    expect(scheduler.grade(first, 'good', later)).toEqual(scheduler.grade(first, 'good', later))
    expect(createFsrsScheduler().grade(first, 'hard', later)).toEqual(
      scheduler.grade(first, 'hard', later),
    )
  })

  test('intervallene vokser når kortet huskes, og faller når det glemmes', () => {
    let state: SrsState | undefined
    let at = now
    const gaps: number[] = []
    for (let i = 0; i < 6; i += 1) {
      state = scheduler.grade(state, 'good', at)
      gaps.push(new Date(state.due).getTime() - at.getTime())
      at = new Date(state.due)
    }
    expect(state?.phase).toBe('review')
    expect(gaps[5]).toBeGreaterThan(gaps[3])
    expect(gaps[3]).toBeGreaterThan(gaps[1])
    const lapsed = state ? scheduler.grade(state, 'again', at) : undefined
    expect(lapsed?.lapses).toBe(1)
    expect(lapsed && new Date(lapsed.due).getTime() - at.getTime()).toBeLessThan(gaps[5])
  })

  test('tilstanden er ren JSON og overlever lagring', () => {
    const state = scheduler.grade(undefined, 'good', now)
    const copy = JSON.parse(JSON.stringify(state)) as SrsState
    expect(copy).toEqual(state)
    expect(scheduler.grade(copy, 'good', new Date(copy.due))).toEqual(
      scheduler.grade(state, 'good', new Date(state.due)),
    )
  })

  test('forhåndsvisningen stemmer med det som faktisk planlegges', () => {
    const preview = scheduler.preview(undefined, now)
    for (const grade of GRADES) {
      expect(preview[grade].toISOString()).toBe(scheduler.grade(undefined, grade, now).due)
    }
  })

  test('isDue og returnsThisSession', () => {
    const again = scheduler.grade(undefined, 'again', now)
    const easy = scheduler.grade(undefined, 'easy', now)
    expect(isDue(undefined, now)).toBe(false)
    expect(isDue(again, now)).toBe(false)
    expect(isDue(again, new Date(again.due))).toBe(true)
    expect(returnsThisSession(again, now)).toBe(true)
    expect(returnsThisSession(easy, now)).toBe(false)
  })

  test('funn: bare Igjen og Vanskelig tar kortet på nytt i samme økt', () => {
    const state = (grade: (typeof GRADES)[number]) => scheduler.grade(undefined, grade, now)
    expect(repeatsThisSession('again', state('again'), now)).toBe(true)
    expect(repeatsThisSession('hard', state('hard'), now)).toBe(true)
    // «Bra» på et nytt kort forfaller om få minutter, men legges ikke sist i økten.
    expect(returnsThisSession(state('good'), now)).toBe(true)
    expect(repeatsThisSession('good', state('good'), now)).toBe(false)
    expect(repeatsThisSession('easy', state('easy'), now)).toBe(false)
    // Teksten i grensesnittet: lært etter «Bra» to ganger, eller «Lett» én gang.
    expect(state('easy').phase).toBe('review')
    expect(state('good').phase).toBe('learning')
    const second = new Date(now.getTime() + 11 * 60_000)
    expect(scheduler.grade(state('good'), 'good', second).phase).toBe('review')
  })

  test('funn: hva som venter etter økten: forfalt, senere i dag og i morgen', () => {
    const at = (minutes: number): SrsState => ({
      ...scheduler.grade(undefined, 'good', now),
      due: new Date(now.getTime() + minutes * 60_000).toISOString(),
    })
    const states = {
      'card:x:a': at(-5),
      'card:x:b': at(10),
      'card:x:c': at(120),
      'card:x:d': at(24 * 60),
      'card:x:e': at(5 * 24 * 60),
    }
    const all = [...Object.keys(states), 'card:x:unseen']
    const waiting = upcoming(all, states, now)
    expect(waiting).toMatchObject({ due: 1, today: 2, tomorrow: 1 })
    expect(waiting.first?.toISOString()).toBe(states['card:x:b'].due)
    expect(upcoming([], states, now)).toEqual({ due: 0, today: 0, tomorrow: 0, first: null })
  })

  test('dagens økt: forfalte kort først, og et begrenset antall nye', () => {
    const cards = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id }))
    const past = (minutes: number): SrsState => ({
      ...scheduler.grade(undefined, 'good', now),
      due: new Date(now.getTime() - minutes * 60_000).toISOString(),
    })
    const states = { a: past(5), b: past(50), c: scheduler.grade(undefined, 'easy', now) }
    const plan = planSession(cards, states, now, 2, 0)
    expect(plan.due.map((card) => card.id)).toEqual(['b', 'a'])
    expect(plan.fresh.map((card) => card.id)).toEqual(['d', 'e'])
    expect(plan.waiting).toBe(1)
    // Nye kort som alt er tatt i dag, teller mot grensen.
    expect(planSession(cards, states, now, 2, 1).fresh.map((card) => card.id)).toEqual(['d'])
    expect(planSession(cards, states, now, 2, 5).fresh).toEqual([])
    expect(planSession(cards, states, now, 0, 0)).toMatchObject({ fresh: [], waiting: 3 })
  })

  test('intervaller skrives kort', () => {
    const plus = (minutes: number): Date => new Date(now.getTime() + minutes * 60_000)
    expect(formatInterval(now, plus(0.5))).toBe('under 1 min')
    expect(formatInterval(now, plus(10))).toBe('10 min')
    expect(formatInterval(now, plus(180))).toBe('3 t')
    expect(formatInterval(now, plus(4 * 24 * 60))).toBe('4 d')
    expect(formatInterval(now, plus(90 * 24 * 60))).toBe('3 md')
  })
})

/* ---------- dagsmål og rekke ---------- */

describe('dagsmål og rekke', () => {
  const today = new Date(2026, 10, 19, 14, 0, 0)

  /** Fremdrift der `pattern` er dagene frem til og med i dag: ✓ = mål nådd, · = ikke. */
  function withDays(pattern: string, goal = 10): Progress {
    const marks = [...pattern.replaceAll(' ', '')]
    const days: Progress['days'] = {}
    marks.forEach((mark, index) => {
      const day = shiftDay(dayKey(today), index - (marks.length - 1))
      days[day] = { done: mark === '✓' ? goal : 3, newCards: 0, goal }
    })
    return { ...withSettings(emptyProgress(), { dailyGoal: goal }), days }
  }

  test('dager på rad med nådd mål', () => {
    expect(streakOf(withDays('✓ ✓ ✓'), today)).toMatchObject({ days: 3, metToday: true })
    expect(streakOf(withDays('· ✓ ✓ ✓'), today).days).toBe(3)
    expect(streakOf(emptyProgress(), today)).toMatchObject({ days: 0, today: 0, metToday: false })
  })

  test('i dag regnes ikke som en glipp før dagen er over', () => {
    expect(streakOf(withDays('✓ ✓ ·'), today)).toMatchObject({
      days: 2,
      metToday: false,
      onGrace: false,
      today: 3,
    })
  })

  test('én glipp tilgis når målet ble nådd dagen før, og telles ikke med', () => {
    expect(streakOf(withDays('✓ · ✓'), today)).toMatchObject({ days: 2, onGrace: false })
    expect(streakOf(withDays('✓ ✓ · ✓ ✓'), today).days).toBe(4)
    // Glippen var i går, og i dag er ikke målet nådd ennå: rekken lever på nåde.
    expect(streakOf(withDays('✓ · ·'), today)).toMatchObject({ days: 1, onGrace: true })
  })

  test('to glipper på rad bryter rekken', () => {
    expect(streakOf(withDays('✓ ✓ · · ✓'), today).days).toBe(1)
    expect(streakOf(withDays('✓ ✓ · · ·'), today).days).toBe(0)
    // En glipp tilgis ikke når dagen før den også manglet målet.
    expect(streakOf(withDays('· · ✓'), today).days).toBe(1)
  })

  test('funn: høyst én glipp tilgis per sju dager', () => {
    // To glipper med én dag mellom: den andre (eldste) bryter rekken.
    expect(streakOf(withDays('✓ · ✓ · ✓'), today).days).toBe(2)
    // Annenhver dag holder ikke rekken i live: den blir aldri lengre enn to.
    expect(streakOf(withDays('✓ · ✓ · ✓ · ✓ · ✓ · ✓ · ✓ · ✓ · ✓ · ✓'), today)).toMatchObject({
      days: 2,
      onGrace: false,
    })
    // Sju dager fra den forrige tilgitte glippen kan en ny tilgis.
    expect(streakOf(withDays('✓ · ✓ ✓ ✓ ✓ ✓ ✓ · ✓'), today).days).toBe(8)
    expect(streakOf(withDays('✓ ✓ · ✓ ✓ ✓ ✓ ✓ · ✓'), today).days).toBe(6)
  })

  test('uten dagsmål finnes ingen rekke', () => {
    const off = withSettings(withDays('✓ ✓ ✓'), { dailyGoal: 0 })
    expect(streakOf(off, today)).toMatchObject({ goal: 0, days: 0, metToday: false })
  })

  test('målet som gjaldt den dagen, avgjør, også om målet endres senere', () => {
    const raised = withSettings(withDays('✓ ✓ ·', 10), { dailyGoal: 50 })
    expect(streakOf(raised, today).days).toBe(2)
  })

  test('dagnøkler følger lokal dato og tåler månedsskifte', () => {
    expect(dayKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
    expect(shiftDay('2026-03-01', -1)).toBe('2026-02-28')
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01')
  })
})

/* ---------- lagring ---------- */

describe('fremdrift: registrering', () => {
  const now = new Date(2026, 10, 19, 9, 0, 0)

  test('en besvarelse lagrer resultatet og teller én gang mot dagsmålet', () => {
    const one = recordAnswers(emptyProgress(), { 'q:q-a': 0.5 }, now)
    expect(one.results['q:q-a']).toEqual({ n: 1, history: [{ d: '2026-11-19', s: 0.5 }] })
    expect(one.days['2026-11-19']).toEqual({ done: 1, newCards: 0, goal: 20 })
    // En reguleringsoppgave har flere rader, men er én besvarelse.
    const two = recordAnswers(one, { 'reg:x:r1': 1, 'reg:x:r2': 0 }, now)
    expect(two.days['2026-11-19'].done).toBe(2)
    expect(lastScore(two, 'reg:x:r1')).toBe(1)
    expect(lastScore(two, 'reg:x:r2')).toBe(0)
    expect(lastScore(two, 'reg:x:r3')).toBeUndefined()
    // Den gamle fremdriften er urørt.
    expect(one.results['reg:x:r1']).toBeUndefined()
  })

  test('funn: samme oppgave teller én gang per dag mot dagsmålet', () => {
    const tomorrow = new Date(2026, 10, 20, 9, 0, 0)
    let progress = recordAnswers(emptyProgress(), { 'q:q-a': 0.5 }, now)
    progress = recordAnswers(progress, { 'q:q-a': 1 }, now)
    // Begge forsøkene er lagret, men dagsmålet har bare fått én.
    expect(progress.results['q:q-a'].n).toBe(2)
    expect(progress.days['2026-11-19'].done).toBe(1)
    // En reguleringsoppgave teller når minst én av radene er ny i dag.
    progress = recordAnswers(progress, { 'reg:x:r1': 1, 'reg:x:r2': 1 }, now)
    expect(progress.days['2026-11-19'].done).toBe(2)
    progress = recordAnswers(progress, { 'reg:x:r1': 1, 'reg:x:r2': 0 }, now)
    expect(progress.days['2026-11-19'].done).toBe(2)
    // Neste dag teller den igjen.
    progress = recordAnswers(progress, { 'q:q-a': 1 }, tomorrow)
    expect(progress.days['2026-11-20'].done).toBe(1)
    // Et kort som kommer tilbake i samme økt, fyller ikke dagsmålet.
    const scheduler = createFsrsScheduler()
    const first = scheduler.grade(undefined, 'again', now)
    let cards = recordCard(emptyProgress(), 'card:x:y', first, 0, now, true)
    cards = recordCard(cards, 'card:x:y', scheduler.grade(first, 'good', now), 1, now, false)
    expect(cards.days['2026-11-19']).toMatchObject({ done: 1, newCards: 1 })
    expect(cards.results['card:x:y'].n).toBe(2)
  })

  test('påminnelsen om sikkerhetskopi teller øvingsdager siden siste eksport', () => {
    let progress = emptyProgress()
    for (let day = 10; day < 18; day += 1) {
      progress = recordAnswers(progress, { [`q:q-${day}`]: 1 }, new Date(2026, 10, day, 9))
    }
    expect(practiceDaysSinceBackup(progress)).toBe(8)
    expect(practiceDaysSinceBackup(progress)).toBeGreaterThanOrEqual(BACKUP_REMINDER_DAYS)
    const backed = withSettings(progress, { lastBackup: '2026-11-15' })
    expect(practiceDaysSinceBackup(backed)).toBe(2)
    // Feltet overlever lagring, og en eldre lagring uten feltet leses som «aldri».
    expect(parseProgress(serializeProgress(backed)).progress.settings.lastBackup).toBe('2026-11-15')
    const old = JSON.parse(serializeProgress(progress)) as { settings: Record<string, unknown> }
    delete old.settings.lastBackup
    const read = parseProgress(JSON.stringify(old))
    expect(read.status).toBe('ok')
    expect(read.progress.settings.lastBackup).toBeNull()
  })

  test('bare de siste dagsforsøkene huskes', () => {
    let progress = emptyProgress()
    for (let i = 0; i < MAX_HISTORY + 4; i += 1) {
      progress = recordAnswers(progress, { 'q:q-a': i % 2 }, new Date(2026, 10, 1 + i, 9))
    }
    expect(progress.results['q:q-a'].n).toBe(MAX_HISTORY + 4)
    expect(progress.results['q:q-a'].history).toHaveLength(MAX_HISTORY)
    expect(progress.results['q:q-a'].history[0].d).toBe('2026-11-05')
  })

  test('versjon 2: bare det første forsøket hver dag står i historikken', () => {
    let progress = emptyProgress()
    for (let i = 0; i < MAX_HISTORY + 4; i += 1) {
      progress = recordAnswers(progress, { 'q:q-a': i % 2 }, now)
    }
    expect(progress.results['q:q-a']).toEqual({
      n: MAX_HISTORY + 4,
      history: [{ d: '2026-11-19', s: 0 }],
    })
  })

  test('et kort lagrer plan og resultat, og nye kort telles for dagen', () => {
    const scheduler = createFsrsScheduler()
    const state = scheduler.grade(undefined, 'good', now)
    const one = recordCard(emptyProgress(), 'card:x:y', state, 1, now, true)
    expect(one.cards['card:x:y']).toEqual(state)
    expect(one.results['card:x:y'].history).toEqual([{ d: '2026-11-19', s: 1 }])
    expect(one.days['2026-11-19']).toMatchObject({ done: 1, newCards: 1 })
    const two = recordCard(one, 'card:x:z', scheduler.grade(undefined, 'again', now), 0, now, true)
    expect(two.days['2026-11-19']).toMatchObject({ done: 2, newCards: 2 })
  })
})

describe('fremdrift: lesing og overgang mellom versjoner', () => {
  const now = new Date(2026, 10, 19, 9, 0, 0)

  function sample(): Progress {
    const scheduler = createFsrsScheduler()
    let progress = recordAnswers(emptyProgress(), { 'q:q-a': 0.75, 'hub:pyruvate': 0.5 }, now)
    progress = recordCard(
      progress,
      'card:enzyme-of:pfk1',
      scheduler.grade(undefined, 'good', now),
      1,
      now,
      true,
    )
    progress = withSettings(progress, { uptoWeek: 13, area: 'area-glycolysis', dailyGoal: 30 })
    return { ...progress, milestones: { 'ms:hubs:all': '2026-11-19' } }
  }

  test('ingenting lagret gir tom fremdrift', () => {
    expect(parseProgress(null)).toEqual({ progress: emptyProgress(), status: 'empty', dropped: 0 })
    expect(parseProgress('').status).toBe('empty')
  })

  test('det som lagres, leses likt tilbake', () => {
    const progress = sample()
    expect(parseProgress(serializeProgress(progress))).toEqual({
      progress,
      status: 'ok',
      dropped: 0,
    })
  })

  test('eksportfilen leses likt tilbake', () => {
    const progress = sample()
    const text = exportProgress(progress, now)
    expect(JSON.parse(text)).toMatchObject({
      version: PROGRESS_VERSION,
      exportedAt: expect.any(String),
    })
    expect(parseProgress(text)).toEqual({ progress, status: 'ok', dropped: 0 })
  })

  test('ulesbar tekst og feil form gir tom fremdrift med status invalid', () => {
    for (const text of [
      '{',
      '[]',
      '"tekst"',
      '{"results":{}}',
      '{"version":"1"}',
      '{"version":1.5}',
    ]) {
      expect(parseProgress(text), text).toEqual({
        progress: emptyProgress(),
        status: 'invalid',
        dropped: 0,
      })
    }
  })

  test('en nyere versjon leses ikke, og meldes som newer', () => {
    const newer = JSON.stringify({ ...sample(), version: PROGRESS_VERSION + 1 })
    expect(parseProgress(newer)).toEqual({ progress: emptyProgress(), status: 'newer', dropped: 0 })
  })

  test('ugyldige innføringer forkastes én og én, resten beholdes', () => {
    const progress = sample()
    const damaged = JSON.parse(serializeProgress(progress)) as Record<
      string,
      Record<string, unknown>
    >
    damaged.results['q:q-b'] = { n: 0, history: [] }
    damaged.results['uten kolon'] = { n: 1, history: [{ d: '2026-11-19', s: 1 }] }
    damaged.results['q:q-c'] = { n: 1, history: [{ d: '2026-11-19', s: 7 }] }
    damaged.cards['card:x:y'] = { due: 'ikke en dato' }
    damaged.days['i går'] = { done: 1, newCards: 0, goal: 10 }
    damaged.settings.dailyGoal = -4
    damaged.settings.uptoWeek = 'tretten'
    const parsed = parseProgress(JSON.stringify(damaged))
    expect(parsed.status).toBe('repaired')
    expect(parsed.dropped).toBe(7)
    expect(parsed.progress.results).toEqual(progress.results)
    expect(parsed.progress.cards).toEqual(progress.cards)
    expect(parsed.progress.days).toEqual(progress.days)
    // De to ødelagte innstillingene faller tilbake til standarden. Resten står.
    expect(parsed.progress.settings).toEqual({
      ...progress.settings,
      dailyGoal: emptyProgress().settings.dailyGoal,
      uptoWeek: null,
    })
  })

  test('kroken for overgang: en eldre versjon føres frem ett trinn om gangen', () => {
    // Oppdiktet versjon 0, der resultatene het «scores» og bare hadde siste andel riktig.
    const old = JSON.stringify({ version: 0, scores: { 'q:q-a': 0.5 }, day: '2026-11-18' })
    const migrations = {
      0: (data: Record<string, unknown>) => ({
        results: Object.fromEntries(
          Object.entries(data.scores as Record<string, number>).map(([key, s]) => [
            key,
            { n: 1, history: [{ d: data.day, s }] },
          ]),
        ),
      }),
    }
    const parsed = parseProgress(old, { migrations: { ...MIGRATIONS, ...migrations } })
    expect(parsed.status).toBe('migrated')
    expect(parsed.progress.version).toBe(PROGRESS_VERSION)
    expect(parsed.progress.results).toEqual({
      'q:q-a': { n: 1, history: [{ d: '2026-11-18', s: 0.5 }] },
    })
    expect(parsed.progress.settings).toEqual(emptyProgress().settings)
  })

  test('kroken for overgang: flere trinn kjøres i rekkefølge', () => {
    const calls: number[] = []
    const migrations = {
      1: (data: Record<string, unknown>) => {
        calls.push(1)
        return { ...data, results: { 'q:q-a': { n: 1, history: [{ d: '2026-11-18', s: 1 }] } } }
      },
      2: (data: Record<string, unknown>) => {
        calls.push(2)
        return data
      },
    }
    const parsed = parseProgress(JSON.stringify({ version: 1 }), { migrations, currentVersion: 3 })
    expect(calls).toEqual([1, 2])
    expect(parsed.status).toBe('migrated')
    expect(Object.keys(parsed.progress.results)).toEqual(['q:q-a'])
  })

  test('kroken for overgang: en versjon uten overgang, eller en som feiler, leses ikke', () => {
    expect(parseProgress(JSON.stringify({ version: 0 })).status).toBe('invalid')
    const failing = {
      0: (): Record<string, unknown> => {
        throw new Error('ødelagt')
      },
    }
    // En overgang som feiler, meldes for seg: den gamle teksten skal da ikke skrives over.
    expect(parseProgress(JSON.stringify({ version: 0 }), { migrations: failing }).status).toBe(
      'migration-failed',
    )
  })
})

/* ---------- mestring ---------- */

describe('mestring', () => {
  const item = (
    key: string,
    part: CatalogItem['part'],
    extra: Partial<CatalogItem> = {},
  ): CatalogItem => ({
    key,
    part,
    areaIds: ['area-one'],
    pathwayIds: [],
    week: 13,
    ...extra,
  })
  const result = (...scores: number[]) => ({
    n: scores.length,
    history: scores.map((s, index) => ({ d: `2026-11-${String(10 + index).padStart(2, '0')}`, s })),
  })

  test('en oppgave teller snittet av de tre siste forsøkene, og 0 uten forsøk', () => {
    expect(itemValue(undefined)).toBe(0)
    expect(itemValue(result(1))).toBe(1)
    expect(itemValue(result(0, 0, 1, 1, 1))).toBe(1)
    expect(itemValue(result(1, 0, 0.5))).toBeCloseTo(0.5)
  })

  const many = (prefix: string, part: CatalogItem['part'], count: number): CatalogItem[] =>
    Array.from({ length: count }, (_, index) => item(`${prefix}:${index}`, part))
  const allRight = (items: readonly CatalogItem[]) =>
    Object.fromEntries(items.map((entry) => [entry.key, result(1)]))

  test('funn: delene veies etter hva eksamen spør om, ikke likt', () => {
    const items = [item('q:a', 'explain'), ...many('card:x', 'cards', 10)]
    const mastery = masteryOf(items, { 'q:a': result(1) })
    // Forklar kort veier 0,4 og kort 0,15. Med bare de to delene: 0,4 / 0,55.
    expect(mastery.parts).toEqual([
      { part: 'explain', items: 1, tried: 1, value: 1, weight: 0.4 / 0.55, merged: [] },
      { part: 'cards', items: 10, tried: 0, value: 0, weight: 0.15 / 0.55, merged: [] },
    ])
    expect(mastery.value).toBeCloseTo(0.4 / 0.55)
    // Høyt tall, men kortene er ikke rørt: nivået stopper på «på vei».
    expect(mastery).toMatchObject({ items: 11, tried: 1, level: 2 })
    expect(weakestPart(mastery)).toBe('cards')
    expect(masteryExplanation(mastery)).toContain('Forklar kort: 100 % (1 av 1 prøvd), vekt 73 %')

    // Alle fire delene til stede: vektene er 0,4, 0,3, 0,15 og 0,15.
    const all = [
      ...many('q', 'explain', 3),
      ...many('reg:x', 'regulation', 3),
      ...many('hub', 'hubs', 3),
      ...many('card:x', 'cards', 3),
    ]
    const parts = masteryOf(all, {}).parts
    expect(parts.map((part) => part.weight)).toEqual([0.4, 0.3, 0.15, 0.15])
    expect(PART_WEIGHTS).toEqual({ explain: 0.4, regulation: 0.3, hubs: 0.15, cards: 0.15 })
  })

  test('funn: «god» kan ikke nås uten å ha øvd på spørsmål i eksamensform', () => {
    const items = [
      ...many('q', 'explain', 9),
      ...many('reg:x', 'regulation', 20),
      ...many('hub', 'hubs', 4),
      ...many('card:x', 'cards', 40),
    ]
    // Alt riktig unntatt «Forklar kort», som ikke er prøvd.
    const drills = masteryOf(items, allRight(items.filter((entry) => entry.part !== 'explain')))
    expect(drills.value).toBeCloseTo(0.6)
    expect(drills.level).toBe(2)
    // Bare kort og knutepunkter.
    const light = masteryOf(
      items,
      allRight(items.filter((entry) => entry.part === 'cards' || entry.part === 'hubs')),
    )
    expect(light.value).toBeCloseTo(0.3)
    expect(light.level).toBe(1)
    // Alt riktig gir «sikker».
    expect(masteryOf(items, allRight(items)).level).toBe(4)
    // Samme regel på det ekte innholdet: uansett utvalg gir ingen «Forklar kort» aldri «god».
    const catalog = loadCatalog()
    for (const area of catalog.index.areas) {
      const own = catalog.items.filter((entry) => entry.areaIds.includes(area.id))
      const none = masteryOf(own, allRight(own.filter((entry) => entry.part !== 'explain')))
      expect(none.level, area.id).toBeLessThan(3)
    }
  })

  test('funn: en del med færre enn tre oppgaver er ikke en egen del', () => {
    // To reguleringsrader og ett knutepunkt (som i fettsyreområdet) blir én del.
    const items = [
      ...many('q', 'explain', 9),
      ...many('reg:x', 'regulation', 2),
      item('hub:m', 'hubs'),
      ...many('card:x', 'cards', 40),
    ]
    const mastery = masteryOf(items, { 'reg:x:0': result(1), 'hub:m': result(1) })
    expect(mastery.parts.map((part) => [part.part, part.items, part.merged])).toEqual([
      ['explain', 9, []],
      ['regulation', 3, ['hubs']],
      ['cards', 40, []],
    ])
    const pooled = mastery.parts[1]
    expect(pooled.value).toBeCloseTo(2 / 3)
    expect(pooled.weight).toBeCloseTo(0.3 / 0.85)
    // Én reguleringsoppgave og ett knutepunkt gir ikke lenger halve mestringen.
    expect(mastery.value).toBeCloseTo((2 / 3) * (0.3 / 0.85))
    expect(mastery.level).toBe(1)
    expect(masteryExplanation(mastery)).toContain('Hva skjer når og Knutepunkter')
    // Tre eller flere i hver: egne deler.
    const big = masteryOf([...many('reg:x', 'regulation', 3), ...many('hub', 'hubs', 3)], {})
    expect(big.parts.map((part) => part.part)).toEqual(['regulation', 'hubs'])
  })

  test('funn: et kort teller først når det er lært, og halvt når det er forfalt lenge', () => {
    const now = new Date(2026, 10, 19, 12)
    const scheduler = createFsrsScheduler()
    const once = scheduler.grade(undefined, 'good', now)
    // Ett «Bra» på et nytt kort: fortsatt i læringstrinnene.
    expect(once.phase).toBe('learning')
    expect(itemValue(result(1), { state: once, now })).toBe(0)
    const later = new Date(now.getTime() + 15 * 60_000)
    const learned = scheduler.grade(once, 'good', later)
    expect(learned.phase).toBe('review')
    expect(itemValue(result(1, 1), { state: learned, now: later })).toBe(1)
    // Forfalt med mer enn ett intervall: teller halvt.
    const due = new Date(learned.due)
    const slightly = new Date(due.getTime() + 0.5 * learned.scheduledDays * 86_400_000)
    const long = new Date(due.getTime() + (learned.scheduledDays + 1) * 86_400_000)
    expect(itemValue(result(1, 1), { state: learned, now: slightly })).toBe(1)
    expect(itemValue(result(1, 1), { state: learned, now: long })).toBe(0.5)
    // Uten tilstand (kortet er vurdert, men planen mangler) teller det ikke.
    expect(itemValue(result(1), { state: undefined, now })).toBe(0)
    // I mestringen: 236 kort vurdert «Bra» én gang gir ikke 100 % på kortene.
    const items = many('card:x', 'cards', 5)
    const states = Object.fromEntries(items.map((entry) => [entry.key, once]))
    const mastery = masteryOf(items, allRight(items), { states, now })
    expect(mastery.parts[0]).toMatchObject({ part: 'cards', tried: 5, value: 0 })
    expect(masteryExplanation(mastery)).toContain('Et kort teller først når det er lært')
  })

  test('nivåene', () => {
    expect(levelOf(0, 0)).toBe(0)
    expect(levelOf(0, 3)).toBe(1)
    expect(levelOf(0.39, 3)).toBe(1)
    expect(levelOf(0.4, 3)).toBe(2)
    expect(levelOf(0.7, 3)).toBe(3)
    expect(levelOf(0.9, 3)).toBe(4)
    // Den svakeste delen setter tak: «god» krever 50 % i alle deler, «sikker» 70 %.
    expect(levelOf(0.75, 3, 0.49)).toBe(2)
    expect(levelOf(0.75, 3, 0.5)).toBe(3)
    expect(levelOf(0.95, 3, 0.69)).toBe(3)
    expect(levelOf(0.95, 3, 0.7)).toBe(4)
    expect(levelOf(0.95, 3, 0.2)).toBe(2)
    expect(masteryOf([], {})).toMatchObject({ value: 0, level: 0, parts: [] })
    expect(weakestPart(masteryOf([], {}))).toBeNull()
  })

  test('regulerte enzymer: riktig de to siste dagene det ble øvd', () => {
    const day = (d: string, s: number) => ({ d, s })
    const once = { n: 1, history: [day('2026-11-18', 1)] }
    expect(correctTwoDaysRunning([once])).toBe(false)
    const twice = { n: 2, history: [day('2026-11-17', 1), day('2026-11-19', 1)] }
    expect(correctTwoDaysRunning([twice])).toBe(true)
    // To forsøk samme dag er én dag.
    const sameDay = { n: 2, history: [day('2026-11-19', 1), day('2026-11-19', 1)] }
    expect(correctTwoDaysRunning([sameDay])).toBe(false)
    // En feil på en annen rad med samme enzym samme dag ødelegger dagen.
    const otherRow = { n: 2, history: [day('2026-11-17', 1), day('2026-11-19', 0)] }
    expect(correctTwoDaysRunning([twice, otherRow])).toBe(false)
    // En gammel feil betyr ikke noe når de to siste dagene er riktige.
    const recovered = {
      n: 3,
      history: [day('2026-11-15', 0), day('2026-11-17', 1), day('2026-11-19', 1)],
    }
    expect(correctTwoDaysRunning([recovered])).toBe(true)
  })

  test('milepælene teller studentens egne resultater', () => {
    const items = [
      item('q:a', 'explain', { repeated: true }),
      item('q:b', 'explain'),
      item('reg:x:r1', 'regulation', { enzymeId: 'e1' }),
      item('reg:y:r1', 'regulation', { enzymeId: 'e1' }),
      item('reg:x:r2', 'regulation', { enzymeId: 'e2' }),
      item('hub:m', 'hubs'),
      item('card:x:1', 'cards'),
    ]
    const areas = [{ id: 'area-one', name: 'første område' }]
    const none = milestonesOf(items, areas, {})
    expect(none.map((milestone) => [milestone.id, milestone.done, milestone.total])).toEqual([
      ['ms:repeated:all', 0, 1],
      ['ms:regulation:area-one', 0, 2],
      ['ms:explain:area-one', 0, 2],
      ['ms:cards:area-one', 0, 1],
      ['ms:hubs:all', 0, 1],
    ])
    expect(none.every((milestone) => !milestone.reached)).toBe(true)
    expect(none[1].text).toBe(
      'Alle regulerte enzymer i første område: riktige to øvingsdager på rad',
    )

    const results = {
      'q:a': result(0.2, 0.8),
      'q:b': result(0.5),
      'reg:x:r1': result(1, 1),
      'reg:y:r1': result(1, 1),
      'reg:x:r2': result(1, 0),
      'hub:m': result(0.75),
      'card:x:1': result(0.5),
    }
    const some = milestonesOf(items, areas, results)
    expect(some.map((milestone) => [milestone.done, milestone.reached])).toEqual([
      [1, true],
      [1, false],
      [1, false],
      [0, false],
      [1, true],
    ])
    expect(newlyReached(some, {})).toEqual(['ms:repeated:all', 'ms:hubs:all'])
    expect(newlyReached(some, { 'ms:hubs:all': '2026-11-01' })).toEqual(['ms:repeated:all'])
  })
})

/* ---------- katalog og filtre ---------- */

describe('katalogen', () => {
  const { graph } = loadGraph()
  const catalog = loadCatalog()

  test('hver resultatnøkkel står én gang og hører til et område', () => {
    const keys = catalog.items.map((entry) => entry.key)
    expect(new Set(keys).size).toBe(keys.length)
    for (const entry of catalog.items) {
      expect(entry.areaIds.length, entry.key).toBeGreaterThan(0)
      for (const id of entry.areaIds) expect(catalog.index.byId.has(id), entry.key).toBe(true)
      for (const id of entry.pathwayIds) expect(graph.pathways.has(id), entry.key).toBe(true)
      // Nøkkelen må kunne lagres (se ITEM_KEY i progress.ts).
      const stored = parseProgress(
        serializeProgress(recordAnswers(emptyProgress(), { [entry.key]: 1 }, new Date())),
      )
      expect(stored.dropped, entry.key).toBe(0)
    }
    expect(catalog.weeks).toEqual([...catalog.weeks].sort((a, b) => a - b))
  })

  test('samme innhold gir samme katalog', () => {
    const again = buildCatalog(graph, loadQuiz().content)
    expect(again.items).toEqual(catalog.items)
  })

  test('filtrene: til og med moduluke, område og stilt flere ganger', () => {
    const all = { uptoWeek: null, area: null, repeatedOnly: false }
    expect(filterQuestions(catalog.questions, all)).toHaveLength(catalog.questions.length)
    const early = filterQuestions(catalog.questions, { ...all, uptoWeek: 13 })
    expect(early.length).toBeGreaterThan(0)
    expect(early.every((entry) => entry.moduleWeek <= 13)).toBe(true)
    const repeated = filterQuestions(catalog.questions, { ...all, repeatedOnly: true })
    expect(repeated.length).toBeGreaterThan(0)
    expect(repeated.every((entry) => entry.askedRepeatedly)).toBe(true)
    const area = filterQuestions(catalog.questions, { ...all, area: 'area-glycogen' })
    expect(area.every((entry) => entry.area === 'area-glycogen')).toBe(true)
    expect(inScope({ ...all, uptoWeek: 13 }, 14, ['area-fat'])).toBe(false)
    expect(inScope({ ...all, area: 'area-fat' }, 14, ['area-fat', 'area-oxphos'])).toBe(true)
    expect(inScope({ ...all, area: 'area-fat' }, 14, ['area-oxphos'])).toBe(false)
  })

  test('rekkefølgen: uprøvd først (gjengangere foran), så svakest, så eldst', () => {
    const entries = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, repeated: id === 'c' }))
    const day = (d: string, s: number) => ({ history: [{ d, s }] })
    const results = {
      a: day('2026-11-19', 0.9),
      b: day('2026-11-18', 0.2),
      e: day('2026-11-17', 0.2),
    }
    const order = practiceOrder(
      entries,
      (entry) => entry.id,
      results,
      (entry) => entry.repeated,
    )
    expect(order.map((entry) => entry.id)).toEqual(['c', 'd', 'e', 'b', 'a'])
  })

  test('spørsmålsnøkkelen', () => {
    expect(questionKey(catalog.questions[0])).toBe(`q:${catalog.questions[0].id}`)
  })
})

/* ---------- moduluker ---------- */

describe('moduluker: samme kilde som ukevisningen på kartet', () => {
  const { graph } = loadGraph()
  const { content } = loadQuiz()
  const catalog = loadCatalog()
  const weeks = weekIndex(graph)
  const index = catalog.index

  test('kort, reguleringsrader og kartoppgaver har uken kildene gir trinnet eller veien', () => {
    // Uken til et trinn er den kildene gir, unntatt der alle veiene trinnet står i, har en
    // uttrykkelig moduluke (`moduleWeeks`): da gjelder veiens (neste test).
    const overridden = new Set(['fatty-acid-synthesis'])
    const ofReaction = (reactionId: string, fallback: number): number => {
      const own = pathwaysOfReaction(graph, reactionId)
        .map((hit) => hit.pathway)
        .filter(hasContent)
      return own.length > 0 && own.every((pathway) => overridden.has(pathway.id))
        ? 15
        : earliestWeek(weeks.reactions.get(reactionId), fallback)
    }
    for (const card of catalog.cards) {
      const expected = card.reactionId
        ? ofReaction(card.reactionId, card.area.moduleWeek)
        : earliestWeek(weeks.pathways.get(card.pathwayId ?? ''), card.area.moduleWeek)
      expect(card.week, card.id).toBe(expected)
    }
    for (const item of catalog.regulation) {
      for (const row of item.rows) {
        expect(row.week, row.key).toBe(ofReaction(row.reaction.id, item.area.moduleWeek))
      }
      const targets = item.rows.filter((row) => row.expected !== 'none')
      expect(item.week, item.id).toBe(Math.min(...targets.map((row) => row.week)))
    }
    for (const prompt of catalog.mapPrompts) {
      if (prompt.week === undefined) continue
      const derived = prompt.reactionId
        ? weeks.reactions.get(prompt.reactionId)
        : weeks.pathways.get(prompt.pathwayIds[0])
      expect(weeksOf(derived ?? weeks.pathways.get('glycolysis')!), prompt.key).toContain(
        prompt.week,
      )
    }
    // Hver uke i katalogen er en uke ukevisningen også kjenner.
    for (const week of catalog.weeks) expect(weeks.weeks, String(week)).toContain(week)
    expect(catalog.weeks).toEqual([13, 14, 15])
  })

  test('knutepunkter: en inngang eller utgang har den tidligste uken blant veiene sine', () => {
    for (const hub of catalog.hubs) {
      for (const entry of hub.entries) {
        const own = entry.pathways
          .filter((pathway) => index.ofPathway.has(pathway.id))
          .map((pathway) =>
            earliestWeek(
              weeks.pathways.get(pathway.id),
              index.ofPathway.get(pathway.id)?.moduleWeek ?? 0,
            ),
          )
        if (own.length === 0) expect(entry.week, entry.key).toBeUndefined()
        else expect(entry.week, entry.key).toBe(Math.min(...own))
      }
    }
  })

  test('områdets moduluke er uken kildene gir veiene i området', () => {
    // `moduleWeek` på området er bare navnet på uken. Sier kildene noe annet om en vei,
    // er det området som må rettes (eller veien flyttes), ikke oppgavene.
    for (const area of content.areas) {
      for (const pathwayId of area.pathways) {
        expect(index.weekOfPathway.get(pathwayId), `${area.id}: ${pathwayId}`).toBe(area.moduleWeek)
      }
    }
  })

  test('«til og med» i Øv dekker det samme som «til og med» på kartet', () => {
    const stricter = new Set([
      'acetyl-coa-carboxylase',
      'fatty-acid-synthase-priming',
      'fatty-acid-synthase-elongation',
      'fatty-acid-synthase-release',
    ])
    for (const upto of [10, 11, 12, 13, 14, 15, 16, 30]) {
      const filter = pensumAsWeekFilter(upto)
      for (const [pathwayId, week] of index.weekOfPathway) {
        expect(inPensum(week, upto), `${pathwayId} t.o.m. ${upto}`).toBe(
          pathwayInFilter(weeks, pathwayId, filter),
        )
      }
      for (const [reactionId, week] of index.weekOfReaction) {
        // Kartet markerer også støtteukene (membrantransport, enzymregulering). De er ikke
        // pensum for trinnet, så Øv kan være strengere enn kartet, men aldri rausere.
        const onMap = reactionInFilter(weeks, reactionId, filter)
        const own = weekMatches(weeksOf(weeks.reactions.get(reactionId)!), filter)
        // Trinnene i fettsyresyntesen (et læreboktillegg med egen moduluke på veien) er
        // markert på kartet fra moduluke 14, men øves først fra moduluke 15.
        if (!stricter.has(reactionId)) {
          expect(inPensum(week, upto), `${reactionId} t.o.m. ${upto}`).toBe(own)
        }
        if (inPensum(week, upto)) expect(own, `${reactionId} t.o.m. ${upto}`).toBe(true)
        if (inPensum(week, upto)) expect(onMap, `${reactionId} t.o.m. ${upto}`).toBe(true)
      }
    }
    for (const reactionId of stricter) {
      expect(inPensum(index.weekOfReaction.get(reactionId) ?? 0, 14), reactionId).toBe(false)
      expect(reactionInFilter(weeks, reactionId, pensumAsWeekFilter(14)), reactionId).toBe(true)
    }
    expect(inPensum(14, null)).toBe(true)
    expect(inPensum(14, 14)).toBe(true)
    expect(inPensum(15, 14)).toBe(false)
  })

  test('funn: støtteukene teller ikke som pensum i Øv', () => {
    // PFK-1 er eksempel på allosterisk regulering i moduluke 12, og transporttrinn er
    // markert i moduluke 11. Trinnene er likevel forelest med veiene sine.
    expect(weeks.support.get('pfk1')).toContain(12)
    expect(index.weekOfReaction.get('pfk1')).toBe(13)
    expect(weeks.support.get('pyruvate-carrier')).toContain(11)
    expect(index.weekOfReaction.get('pyruvate-carrier')).toBe(13)
    expect(catalog.items.some((item) => item.week < 13)).toBe(false)
  })

  test('funn: et trinn i en vei med egen moduluke øves ikke før veien', () => {
    // Acetyl-CoA-karboksylase og fettsyresyntasen er vist på ett lysbilde i forelesningen
    // om β-oksidasjon (moduluke 14, s. 13), og er derfor markert på kartet fra moduluke 14.
    // Fettsyresyntesen er likevel et læreboktillegg som veien uttrykkelig setter til
    // moduluke 15. Kort og reguleringsrader om trinnene ville ellers bragt lærebokstoff
    // (sitrat, insulin, ACP) inn i «til og med moduluke 14».
    const lipids = index.byId.get('area-lipids')
    expect(lipids?.moduleWeek).toBe(15)
    expect(graph.pathways.get('fatty-acid-synthesis')?.moduleWeeks?.primary).toBe(15)
    expect(weeksOf(weeks.reactions.get('acetyl-coa-carboxylase')!)).toEqual([14, 15])
    for (const id of [
      'acetyl-coa-carboxylase',
      'fatty-acid-synthase-priming',
      'fatty-acid-synthase-elongation',
      'fatty-acid-synthase-release',
      'atp-citrate-lyase',
    ]) {
      expect(index.weekOfReaction.get(id), id).toBe(15)
    }
    expect(index.weekOfReaction.get('hormone-sensitive-lipase')).toBe(15)
    expect(index.weekOfPathway.get('fatty-acid-synthesis')).toBe(15)
    // β-oksidasjonen er satt opp i moduluke 14 og 15, og trinnene øves fra den første.
    expect(graph.pathways.get('beta-oxidation')?.moduleWeeks?.also).toEqual([15])
    expect(index.weekOfReaction.get('thiolase')).toBe(14)
    expect(index.weekOfReaction.get('cpt1')).toBe(14)
    // Et trinn som også står i en vei uten overstyring, følger kildene som før.
    expect(index.weekOfReaction.get('acyl-coa-synthetase')).toBe(14)

    const open = (upto: number | null) => areasUpTo(catalog, upto).map((area) => area.id)
    expect(open(13)).toEqual(['area-glycolysis', 'area-pdh-tca'])
    expect(open(14)).not.toContain('area-lipids')
    expect(open(14)).toContain('area-pentose-phosphate')
    expect(open(14)).not.toContain('area-cholesterol')
    expect(open(14)).not.toContain('area-amino-acids')
    expect(open(15)).toEqual(index.areas.map((area) => area.id))
    expect(open(null)).toEqual(index.areas.map((area) => area.id))

    // Ingenting som lages for området, er med til og med moduluke 14.
    const early = (week: number) => inPensum(week, 14)
    expect(
      catalog.cards.filter((card) => card.area.id === 'area-lipids' && early(card.week)),
    ).toEqual([])
    const lipidItems = catalog.regulation.filter((item) => item.area.id === 'area-lipids')
    expect(lipidItems.length).toBeGreaterThan(3)
    for (const item of lipidItems) expect(regulationItemUpTo(item, 14), item.id).toBeNull()
    expect(
      catalog.mapPrompts.filter(
        (prompt) => prompt.areaId === 'area-lipids' && early(prompt.week ?? 99),
      ),
    ).toEqual([])
    // Malonyl-CoA og CPT-I, som forelesningen i moduluke 14 faktisk tar opp, øves der.
    const malonyl = catalog.questions.find((question) => question.id === 'q-malonyl-coa')
    expect(malonyl?.moduleWeek).toBe(14)
    expect(malonyl?.area).toBe('area-fat')
    expect(index.weekOfReaction.get('cpt1')).toBe(14)

    // En oppgave der bare noen av radene er i pensum, stilles med de radene (fikstur
    // under). Med alle radene i pensum er oppgaven urørt.
    for (const item of catalog.regulation) {
      const full = regulationItemUpTo(item, 15)
      expect(full, item.id).toBe(item)
      expect(regulationItemUpTo(item, null), item.id).toBe(item)
    }
  })

  test('et spørsmål står ikke i en tidligere moduluke enn forelesningen det bygger på', () => {
    // Moduluken på et spørsmål settes for hånd, fordi integrasjonsspørsmål med vilje kan
    // stå senere enn området sitt (q-hub-alpha-ketoglutarate). Den kan ikke stå tidligere
    // enn hovedkilden: da ville spørsmålet kreve stoff som ikke er forelest ennå.
    // Hovedkilden står først i `review.sources`, som for reaksjoner og veier
    // (src/derive/moduleWeeks.ts). Senere kilder kan være kryssreferanser til en senere
    // forelesning (fruktose-2,6-bisfosfat foreleses i moduluke 13 og tas opp igjen i 14).
    for (const question of content.questions) {
      const cited = question.review.sources
        .map((ref) => graph.sources.get(ref.source)?.moduleWeek)
        .filter((week): week is number => week !== undefined)
      expect(cited.length, question.id).toBeGreaterThan(0)
      expect(question.moduleWeek, question.id).toBeGreaterThanOrEqual(cited[0])
      // Alle kildene til et spørsmål er forelesninger med moduluke.
      expect(cited.length, question.id).toBe(question.review.sources.length)
      // Og ikke tidligere enn området det hører til foreleses.
      const area = index.byId.get(question.area)
      expect(question.moduleWeek, question.id).toBeGreaterThanOrEqual(area?.moduleWeek ?? 0)
    }
    // Et spørsmål i en senere uke enn området sitt er lov, og finnes.
    const late = content.questions.filter(
      (question) => question.moduleWeek > (index.byId.get(question.area)?.moduleWeek ?? 0),
    )
    expect(late.map((question) => question.id)).toContain('q-hub-alpha-ketoglutarate')
  })

  test('fikstur: uten moduluke på kildene brukes områdets uke, og med en kilde følger oppgaven den', () => {
    const plain = fixture()
    expect(plain.index.weekOfReaction.get('r5')).toBe(14)
    expect(plain.index.weekOfPathway.get('main-way')).toBe(13)

    const files: RawFiles = {
      ...FIXTURE,
      'content/sources.yaml': [
        '- id: late-lecture',
        '  kind: lecture',
        '  citation: Forelesning «Sent», moduluke 20.',
        '  moduleWeek: 20',
      ].join('\n'),
      'content/reactions.yaml': FIXTURE['content/reactions.yaml'].replace(
        /(- id: r5\n[\s\S]*?)review: \{ status: draft \}/,
        '$1review: { status: draft, sources: [{ source: late-lecture, loc: s. 1 }] }',
      ),
    }
    const built = buildFromFiles(files)
    expect(built.graph.sources.get('late-lecture')?.moduleWeek).toBe(20)
    expect(built.graph.reactions.get('r5')?.review.sources[0]?.source).toBe('late-lecture')
    const quiz = parseQuiz({ 'content/questions/areas.yaml': AREAS }, built.graph)
    const late = buildAreaIndex(built.graph, quiz.content.areas)
    expect(late.weekOfReaction.get('r5')).toBe(20)
    expect(late.weekOfReaction.get('r6')).toBe(14)
    const cards = generateCards(built.graph, late)
    expect(cards.find((card) => card.id === 'card:reaction-of:r5')?.week).toBe(20)
    expect(cards.find((card) => card.id === 'card:reaction-of:r6')?.week).toBe(14)
    const rows = generateRegulationItems(built.graph, late).flatMap((item) => item.rows)
    expect(rows.find((row) => row.reaction.id === 'r5')?.week).toBe(20)
  })
})

describe('koblingen mellom pensumvalget i Øv og ukevalget på kartet', () => {
  test('«Vis på kartet» åpner kartet med samme uke og modusen «til og med»', () => {
    expect(pensumAsWeekFilter(null)).toBeNull()
    expect(pensumAsWeekFilter(14)).toEqual({ week: 14, mode: 'upto' })
    expect(mapHrefForPensum(14)).toBe('#/kart?moduluke=14&modus=tom')
    expect(parseWeekQuery(mapHrefForPensum(14))).toEqual(pensumAsWeekFilter(14))
    expect(parseHash(mapHrefForPensum(14))).toEqual({ view: 'map', reaction: null })
  })

  test('de to valgene er like bare når kartet står på «til og med» samme uke', () => {
    expect(sameSelection(null, null)).toBe(true)
    expect(sameSelection({ week: 14, mode: 'upto' }, 14)).toBe(true)
    expect(sameSelection({ week: 14, mode: 'only' }, 14)).toBe(false)
    expect(sameSelection({ week: 15, mode: 'upto' }, 14)).toBe(false)
    expect(sameSelection({ week: 14, mode: 'upto' }, null)).toBe(false)
    expect(sameSelection(null, 14)).toBe(false)
  })

  test('Øv tar over kartets valg som «til og med» den seneste uken med oppgaver', () => {
    const weeks = loadCatalog().weeks
    expect(pensumFromMapWeek({ week: 14, mode: 'upto' }, weeks)).toBe(14)
    // Øv har bare «til og med». Knappen sier det.
    expect(pensumFromMapWeek({ week: 14, mode: 'only' }, weeks)).toBe(14)
    // Moduluke 16 har ingen oppgaver ennå, og støtteukene 11 og 12 har aldri noen.
    expect(pensumFromMapWeek({ week: 16, mode: 'upto' }, weeks)).toBe(15)
    expect(pensumFromMapWeek({ week: 12, mode: 'upto' }, weeks)).toBeNull()
  })

  test('adressen i Øv og Kinetikk får ikke ukevalget, kartet og banearket får det', () => {
    expect(usesWeekQuery({ view: 'map', reaction: null })).toBe(true)
    expect(usesWeekQuery({ view: 'sheet', pathway: 'glycolysis' })).toBe(true)
    expect(usesWeekQuery({ view: 'quiz', tab: 'kort' })).toBe(false)
    expect(usesWeekQuery({ view: 'kinetics', tab: 'ovelser' })).toBe(false)
    // Appen bruker regelen begge steder der adressen skrives.
    const store = readFileSync(new URL('../src/store/app.svelte.ts', import.meta.url), 'utf8')
    expect(store.match(/usesWeekQuery\(/g)?.length).toBe(2)
    expect(store).not.toContain("=== 'kinetics' ? hash")
  })

  test('grensesnittet: lenken til kartet og knappen som tar over kartets valg', () => {
    const view = readFileSync(new URL('../src/views/QuizView.svelte', import.meta.url), 'utf8')
    expect(view).toContain('mapHrefForPensum(settings.uptoWeek)')
    expect(view).toContain('Vis på kartet')
    expect(view).toContain('Øv til og med moduluke {fromMap}')
    // Pensumvalget ligger fortsatt i fremdriften, ikke i adressen.
    expect(view).toContain('quizProgress.setSettings')
    expect(view).not.toContain('app.setWeek')
  })
})

/* ---------- ruter ---------- */

describe('ruter til Øv', () => {
  test('#/ov og fanene', () => {
    expect(parseHash('#/ov')).toEqual({ view: 'quiz', tab: 'oversikt' })
    expect(parseHash('#/ov/forklar')).toEqual({ view: 'quiz', tab: 'forklar' })
    expect(parseHash('#/ov/kort?x=1')).toEqual({ view: 'quiz', tab: 'kort' })
    expect(parseHash('#/ov/tull')).toEqual({ view: 'quiz', tab: 'oversikt', invalid: 'tull' })
    for (const tab of QUIZ_TABS) {
      expect(parseHash(formatRoute({ view: 'quiz', tab }))).toEqual({ view: 'quiz', tab })
    }
    expect(formatRoute({ view: 'quiz', tab: 'oversikt' })).toBe('#/ov')
  })

  test('de andre rutene er uendret', () => {
    expect(parseHash('#/kart')).toEqual({ view: 'map', reaction: null })
    expect(parseHash('#/r/pfk1')).toEqual({ view: 'map', reaction: 'pfk1' })
    expect(parseHash('#/ark/glycolysis')).toEqual({ view: 'sheet', pathway: 'glycolysis' })
    expect(parseHash('#/kinetikk')).toEqual({ view: 'kinetics', tab: 'ovelser' })
  })
})

/* ---------- grensesnittet: det som ikke skal kunne komme tilbake ---------- */

describe('grensesnittet til Øv', () => {
  const read = (path: string): string =>
    readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

  test('funn: temaet til et spørsmål står ikke fremme før stikkordene vises', () => {
    const source = read('src/quiz/ui/Explain.svelte')
    const markup = source.slice(source.indexOf('</script>'))
    // Temaet («Malonyl-CoA og CPT-I») røper ofte svaret. Det står ett sted: i fasiten.
    expect(markup.match(/\.topic\b/g)).toHaveLength(1)
    const hidden = markup.indexOf('{#if !revealed}')
    const shown = markup.indexOf('{:else}', hidden)
    expect(hidden).toBeGreaterThan(0)
    expect(markup.indexOf('{question.topic}')).toBeGreaterThan(shown)
  })

  test('funn: reglene står som tekst på siden, ikke bare som svevetekst', () => {
    const overview = read('src/quiz/ui/Overview.svelte')
    expect(overview).toContain('{#each STREAK_RULES as rule (rule)}')
    expect(overview).toContain('{#each MASTERY_RULES as rule (rule)}')
    expect(overview).not.toContain('Hold pekeren')
    expect(overview).not.toMatch(/title=\{(STREAK|mastery)/)
    // Teksten om rekken følger regelen i streakOf.
    expect(STREAK_RULES.join(' ')).toContain(`per ${GRACE_WINDOW_DAYS} dager`)
    expect(MASTERY_RULES.join(' ')).toContain('40 % «Forklar kort»')
  })

  test('funn: quizruten på kartet dekker ikke ukevalget', () => {
    const bar = read('src/quiz/ui/MapQuizBar.svelte')
    const map = read('src/views/MapView.svelte')
    // Smalere skjerm: ruten står nederst og melder høyden sin, så hjørneknappene viker.
    expect(bar).toContain("const DOCK = '(max-width: 1000px)'")
    expect(bar).toContain('@media (max-width: 1000px)')
    expect(bar).toContain('inset = $bindable(0)')
    expect(bar).not.toContain('top: 5.6rem')
    expect(map).toContain('bind:inset={quizInset}')
    // Bred skjerm: ruten står øverst til høyre. Kontrollene står i skinnen til venstre og i
    // statuslinjen nederst (src/map/rail), så de møtes ikke.
    expect(map).toMatch(/\.rail-slot \{[^}]*top: 12px;[^}]*left: 12px;/)
    expect(map).toMatch(/\.status-slot \{[^}]*bottom: 10px;/)
    expect(bar).toMatch(/\.mq \{[^}]*width: 22rem;/)
    // Smalere skjerm: ruten står nederst, og statuslinjen står over den.
    expect(map).toMatch(/\.status-slot\.above-quiz \{\s*bottom: calc\(var\(--quiz\) \+ 4px\);/)
    // Oppgavene følger pensumvalget i Øv. Viser kartet en annen moduluke, sier ruten det.
    expect(bar).toContain('sameSelection(app.week, pensum)')
    expect(bar).toContain('ikke ukevalget på kartet')
    expect(map).toContain('class:above-quiz={quizInset > 0}')
    // Telefon: linjen nederst (med «Skjul navn») viker for ruten, som selv styrer hva som
    // er skjult. Merket «Navn skjult» i statuslinjen står heller ikke i quizen.
    expect(map).toContain('const barShown = $derived(!narrow || (!panelOpen && quizInset === 0))')
    expect(map).toContain('groups.length > 0 && !mapQuiz.active')
  })

  test('funn: «Kart» i menyen og et bytte av visning avslutter kartquizen', () => {
    const shell = read('src/App.svelte')
    expect(shell).toContain('onclick={leaveMapQuiz}')
    expect(shell).toContain("lastView === 'map' && view !== 'map' && mapQuiz.active")
  })

  test('funn: koblingen til kartets ukevalg står alltid på sin egen linje', () => {
    const view = read('src/views/QuizView.svelte')
    // Linjen kom og gikk med kartets valg, og resten av siden flyttet seg.
    expect(view).not.toContain('{#if settings.uptoWeek !== null || mapDiffers}')
    expect(view.match(/<p class="week-link">/g)).toHaveLength(1)
    expect(view).toMatch(/\.week-link \{[^}]*flex: 1 1 100%;[^}]*min-height: 1\.9rem;/)
    // Fanene på telefon toner ut høyre kant når det står flere utenfor.
    expect(view).toContain('class:more={moreTabs}')
  })

  test('funn: spørsmålet står fremme mens stikkordene krysses av', () => {
    for (const path of ['src/quiz/ui/Explain.svelte', 'src/quiz/ui/Hubs.svelte']) {
      const source = read(path)
      expect(source, path).toContain("revealBelow(keyBox?.closest('article'), keyBox)")
      expect(source, path).not.toContain('bringIntoView(keyBox)')
    }
  })

  test('funn: ingenting i Øv kan gjøre siden bredere enn vinduet', () => {
    // En lang <select> ga 355 px innhold i et vindu på 320 px.
    expect(read('src/views/QuizView.svelte')).toContain('grid-template-columns: minmax(0, 1fr);')
  })
})
