// Tester for banearket: radene bygges fra det ekte innholdet under content/.
// Fasiten her (rekkefølge, antall trinn, hvilke trinn som er irreversible) er skrevet
// uavhengig av YAML-filene.
import { describe, expect, test } from 'vitest'
import { pathwayLedger } from '../src/derive/energy'
import { loadGraph } from '../src/model/load'
import { formatCount, formatDeltaG, formatSigned } from '../src/sheet/labels'
import {
  blankProgress,
  buildRows,
  buildSheet,
  cellKeys,
  groupByPhase,
  HIDEABLE_COLUMNS,
  type HideableColumn,
  hiddenKeys,
  isBlank,
  NET_COFACTORS_KEY,
  netKeys,
  netTermKey,
  noHiddenColumns,
  type Revealed,
  rowHasBlank,
  type SheetRow,
  sourceLabel,
} from '../src/sheet/rows'

const { graph } = loadGraph()

const GLYCOLYSIS_STEPS = [
  'hexokinase',
  'phosphoglucose-isomerase',
  'pfk1',
  'aldolase',
  'triose-phosphate-isomerase',
  'gapdh',
  'phosphoglycerate-kinase',
  'phosphoglycerate-mutase',
  'enolase',
  'pyruvate-kinase',
]

const rows = buildRows(graph, 'glycolysis')

function row(reactionId: string): SheetRow {
  const found = rows.find((r) => r.reactionId === reactionId)
  if (!found) throw new Error(`fant ingen rad for «${reactionId}»`)
  return found
}

const ids = (terms: { id: string }[]) => terms.map((t) => t.id)

describe('radene for glykolysen', () => {
  test('ti rader i riktig rekkefølge, nummerert 1–10', () => {
    expect(rows.map((r) => r.reactionId)).toEqual(GLYCOLYSIS_STEPS)
    expect(rows.map((r) => r.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  })

  test('trinn 6–10 går to ganger per glukose', () => {
    expect(rows.map((r) => r.times)).toEqual([1, 1, 1, 1, 1, 2, 2, 2, 2, 2])
  })

  test('hovedstoffer og kofaktorer står i hver sin kolonne', () => {
    const hk = row('hexokinase')
    expect(ids(hk.substrates)).toEqual(['glucose'])
    expect(ids(hk.products)).toEqual(['glucose-6-phosphate'])
    expect(ids(hk.cofactorsIn)).toContain('atp')
    expect(ids(hk.cofactorsOut)).toContain('adp')

    const aldolase = row('aldolase')
    expect(ids(aldolase.substrates)).toEqual(['fructose-1-6-bisphosphate'])
    expect(ids(aldolase.products).sort()).toEqual([
      'dihydroxyacetone-phosphate',
      'glyceraldehyde-3-phosphate',
    ])
    expect(aldolase.cofactorsIn).toEqual([])
    expect(aldolase.cofactorsOut).toEqual([])
  })

  test('bare trinn 1, 3 og 10 er irreversible, og bare trinn 3 er hastighetsbegrensende', () => {
    expect(rows.filter((r) => !r.reversible).map((r) => r.number)).toEqual([1, 3, 10])
    expect(rows.filter((r) => r.rateLimiting).map((r) => r.number)).toEqual([3])
  })

  test('enzymnavnet skrives «norsk (english, FORK)»', () => {
    const pfk = row('pfk1')
    expect(pfk.enzyme?.id).toBe('pfk1-enzyme')
    expect(pfk.enzyme?.label).toMatch(/^fosfofruktokinase-1 \(phosphofructokinase-1, PFK-1\)$/)
  })

  test('regulering deles i aktivatorer og hemmere', () => {
    const pfk = row('pfk1')
    const activators = pfk.activators.map((r) => r.by)
    const inhibitors = pfk.inhibitors.map((r) => r.by)
    expect(activators).toEqual(expect.arrayContaining(['amp', 'fructose-2-6-bisphosphate']))
    expect(inhibitors).toEqual(expect.arrayContaining(['atp', 'citrate']))
    expect(pfk.activators.every((r) => r.effect === 'activates')).toBe(true)
    expect(pfk.inhibitors.every((r) => r.effect === 'inhibits')).toBe(true)

    const unregulated = row('enolase')
    expect(unregulated.activators).toEqual([])
    expect(unregulated.inhibitors).toEqual([])
  })

  test('isoenzymet i en regulering vises med navn, ikke id', () => {
    const pk = row('pyruvate-kinase')
    const glucagon = pk.inhibitors.find((r) => r.by === 'glucagon')
    expect(glucagon?.isozyme).toBeDefined()
    expect(glucagon?.isozyme).not.toBe('pk-l')
  })

  test('hver rad har må-kunnes-punkter, kilde med sidetall, utkast-status og kartlenke', () => {
    for (const r of rows) {
      expect(r.mustKnow.length, r.reactionId).toBeGreaterThanOrEqual(2)
      expect(r.sources.length, r.reactionId).toBeGreaterThan(0)
      for (const s of r.sources) {
        expect(graph.sources.has(s.source), `${r.reactionId}: ${s.source}`).toBe(true)
        expect(s.citation, r.reactionId).toBeTruthy()
      }
      expect(r.mapHref).toBe(`#/r/${r.reactionId}`)
      expect(r.status).toBe(graph.reactions.get(r.reactionId)?.review.status)
    }
  })

  test('radene deles i de to fasene', () => {
    const groups = groupByPhase(rows)
    expect(groups.map((g) => g.rows.map((r) => r.number))).toEqual([
      [1, 2, 3, 4, 5],
      [6, 7, 8, 9, 10],
    ])
    expect(groups.every((g) => !!g.phase)).toBe(true)
  })
})

describe('arkets hode', () => {
  const sheet = buildSheet(graph, 'glycolysis')!

  test('tittel og kompartment', () => {
    expect(sheet.title).toMatch(/^glykolyse\S* \(glycolysis\)$/)
    expect(sheet.compartments).toEqual(['cytosol'])
    expect(sheet.per).toBe('glukose')
    expect(sheet.rows).toHaveLength(10)
  })

  test('nettoligningen er utledet: glukose → 2 pyruvat, 2 ATP og 2 NADH netto', () => {
    const side = (terms: { id: string; n: number }[]) =>
      Object.fromEntries(terms.map((t) => [t.id, t.n]))
    expect(side(sheet.net.left)).toEqual({ glucose: 1, nad: 2, adp: 2, pi: 2 })
    expect(side(sheet.net.right)).toEqual({ pyruvate: 2, atp: 2, nadh: 2, proton: 2, water: 2 })
    // Hovedstoffene står først på hver side.
    expect(sheet.net.left[0]?.id).toBe('glucose')
    expect(sheet.net.right[0]?.id).toBe('pyruvate')
  })

  test('regnskapet inneholder bare kofaktorer og stemmer med det utledede regnskapet', () => {
    const computed = pathwayLedger(graph, 'glycolysis')
    expect(sheet.ledger.map((e) => e.id)).not.toContain('glucose')
    expect(sheet.ledger.map((e) => e.id)).not.toContain('pyruvate')
    for (const e of sheet.ledger) expect(e.amount, e.id).toBe(computed[e.id])
    expect(sheet.ledger.find((e) => e.id === 'atp')?.amount).toBe(2)
    expect(sheet.ledger.find((e) => e.id === 'nadh')?.amount).toBe(2)
  })

  test('kontrollstatus teller hver innføring én gang', () => {
    expect(sheet.review.total).toBe(sheet.review.draft + sheet.review.checked)
    // Veien, 10 reaksjoner, 10 enzymer, 11 hovedstoffer og 7 kofaktorer.
    expect(sheet.review.total).toBe(1 + 10 + 10 + 11 + 7)
  })

  test('ukjent vei gir null', () => {
    expect(buildSheet(graph, 'finnes-ikke')).toBeNull()
    expect(buildRows(graph, 'finnes-ikke')).toEqual([])
  })
})

describe('anaerob glykolyse', () => {
  const sheet = buildSheet(graph, 'anaerobic-glycolysis')!

  test('11 trinn: glykolysens ti, så laktatdehydrogenase to ganger', () => {
    expect(sheet.rows.map((r) => r.reactionId)).toEqual([
      ...GLYCOLYSIS_STEPS,
      'lactate-dehydrogenase',
    ])
    const ldh = sheet.rows[10]!
    expect(ldh.number).toBe(11)
    expect(ldh.times).toBe(2)
    expect(ids(ldh.substrates)).toEqual(['pyruvate'])
    expect(ids(ldh.products)).toEqual(['lactate'])
    expect(ldh.reversible).toBe(true)
  })

  test('netto: glukose → 2 laktat, 2 ATP og ingen NADH', () => {
    expect(sheet.net.left.find((t) => t.id === 'glucose')?.n).toBe(1)
    expect(sheet.net.right.find((t) => t.id === 'lactate')?.n).toBe(2)
    expect(sheet.ledger.find((e) => e.id === 'atp')?.amount).toBe(2)
    expect(sheet.ledger.map((e) => e.id)).not.toContain('nadh')
    expect(sheet.ledger.map((e) => e.id)).not.toContain('nad')
  })

  test('tre faser', () => {
    expect(groupByPhase(sheet.rows).map((g) => g.rows.length)).toEqual([5, 5, 1])
  })
})

describe('skjulte kolonner', () => {
  const hk = row('hexokinase')
  const pgi = row('phosphoglucose-isomerase')
  const sheet = buildSheet(graph, 'glycolysis')
  if (!sheet) throw new Error('fant ikke banearket for glykolysen')

  /** Avslørte nøkler per kolonne, slik appen holder dem per gruppe. */
  function revealer(initial: [HideableColumn, string][] = []) {
    const set = new Set(initial.map(([column, key]) => `${column}:${key}`))
    const revealed: Revealed = (column, key) => set.has(`${column}:${key}`)
    return {
      revealed,
      add: (column: HideableColumn, key: string) => set.add(`${column}:${key}`),
      clear: () => set.clear(),
    }
  }

  test('ingenting er blankt når ingen kolonne er skjult', () => {
    const hidden = noHiddenColumns()
    const { revealed } = revealer()
    expect(hiddenKeys(rows, hidden)).toEqual([])
    expect(blankProgress(rows, hidden, revealed)).toEqual({ remaining: 0, total: 0 })
    expect(rowHasBlank(hk, hidden, revealed)).toBe(false)
    for (const column of HIDEABLE_COLUMNS) {
      for (const key of cellKeys(hk, column)) {
        expect(isBlank(hidden, revealed, column, key)).toBe(false)
      }
    }
  })

  test('nøklene: enzym-id, metabolitt-id-er, og per rad for kofaktorer og regulering', () => {
    expect(cellKeys(hk, 'enzyme')).toEqual(['hexokinase-enzyme'])
    expect(cellKeys(hk, 'equation')).toEqual(['glucose', 'glucose-6-phosphate'])
    expect(cellKeys(hk, 'cofactors')).toEqual(['hexokinase:cofactors'])
    expect(cellKeys(hk, 'regulation')).toEqual(['hexokinase:regulation'])
  })

  test('en skjult kolonne er blank til nøkkelen er avslørt', () => {
    const hidden = { ...noHiddenColumns(), enzyme: true }
    const { revealed, add } = revealer()
    expect(isBlank(hidden, revealed, 'enzyme', 'hexokinase-enzyme')).toBe(true)
    // Andre kolonner påvirkes ikke.
    expect(isBlank(hidden, revealed, 'equation', 'glucose')).toBe(false)

    add('enzyme', 'hexokinase-enzyme')
    expect(isBlank(hidden, revealed, 'enzyme', 'hexokinase-enzyme')).toBe(false)
    expect(isBlank(hidden, revealed, 'enzyme', 'pfk1-enzyme')).toBe(true)
  })

  test('et avslørt produkt er også avslørt som substrat i neste trinn', () => {
    const hidden = { ...noHiddenColumns(), equation: true }
    const { revealed } = revealer([['equation', 'glucose-6-phosphate']])
    expect(cellKeys(pgi, 'equation')).toContain('glucose-6-phosphate')
    expect(isBlank(hidden, revealed, 'equation', 'glucose-6-phosphate')).toBe(false)
    expect(isBlank(hidden, revealed, 'equation', 'fructose-6-phosphate')).toBe(true)
  })

  test('fremdrift: «vis alle» avslører alt, «skjul igjen» nullstiller', () => {
    const hidden = { ...noHiddenColumns(), equation: true, enzyme: true }
    const keys = hiddenKeys(rows, hidden)
    // 11 metabolitter og 10 enzymer, hver talt én gang.
    expect(keys).toHaveLength(21)
    expect(new Set(keys.map((k) => `${k.column}:${k.key}`)).size).toBe(keys.length)

    const { revealed, add, clear } = revealer()
    expect(blankProgress(rows, hidden, revealed)).toEqual({ remaining: 21, total: 21 })
    add('equation', 'glucose')
    expect(blankProgress(rows, hidden, revealed)).toEqual({ remaining: 20, total: 21 })
    for (const key of keys) add(key.column, key.key) // «vis alle»
    expect(blankProgress(rows, hidden, revealed)).toEqual({ remaining: 0, total: 21 })
    clear() // «skjul igjen»
    expect(blankProgress(rows, hidden, revealed)).toEqual({ remaining: 21, total: 21 })
  })

  test('avslørte nøkler fra andre kolonner teller ikke med', () => {
    const hidden = { ...noHiddenColumns(), regulation: true }
    const { revealed } = revealer([
      ['equation', 'glucose'],
      ['enzyme', 'hexokinase-enzyme'],
    ])
    expect(blankProgress(rows, hidden, revealed)).toEqual({ remaining: 10, total: 10 })
  })

  test('raden holder reaksjonsnavn og «Må kunnes» tilbake til alt i den er avslørt', () => {
    const hidden = { ...noHiddenColumns(), equation: true, enzyme: true }
    const { revealed, add } = revealer()
    expect(rowHasBlank(hk, hidden, revealed)).toBe(true)
    add('enzyme', 'hexokinase-enzyme')
    add('equation', 'glucose')
    expect(rowHasBlank(hk, hidden, revealed)).toBe(true)
    add('equation', 'glucose-6-phosphate')
    expect(rowHasBlank(hk, hidden, revealed)).toBe(false)
    // Neste rad deler bare glukose-6-fosfat med denne, og er fortsatt blank.
    expect(rowHasBlank(pgi, hidden, revealed)).toBe(true)
  })

  test('nettoligningen: hovedstoffer deler nøkkel med tabellen, kofaktorene har én felles', () => {
    expect(netKeys(sheet.net, 'equation')).toEqual(['glucose', 'pyruvate'])
    expect(netKeys(sheet.net, 'cofactors')).toEqual([NET_COFACTORS_KEY])
    expect(netKeys(sheet.net, 'enzyme')).toEqual([])
    const terms = [...sheet.net.left, ...sheet.net.right]
    const byId = (id: string) => {
      const term = terms.find((t) => t.id === id)
      if (!term) throw new Error(`fant ikke ${id} i nettoligningen`)
      return term
    }
    expect(netTermKey(byId('pyruvate'))).toEqual({ column: 'equation', key: 'pyruvate' })
    expect(netTermKey(byId('atp'))).toEqual({ column: 'cofactors', key: NET_COFACTORS_KEY })
  })

  test('«vis alle» og telleren tar med nettoligningen', () => {
    const hidden = { ...noHiddenColumns(), cofactors: true }
    const withoutNet = hiddenKeys(rows, hidden)
    const withNet = hiddenKeys(rows, hidden, sheet.net)
    expect(withoutNet).toHaveLength(10)
    expect(withNet).toHaveLength(11)
    expect(withNet).toContainEqual({ column: 'cofactors', key: NET_COFACTORS_KEY })

    const { revealed, add } = revealer()
    for (const key of withoutNet) add(key.column, key.key)
    expect(blankProgress(rows, hidden, revealed, sheet.net)).toEqual({ remaining: 1, total: 11 })
    for (const key of withNet) add(key.column, key.key)
    expect(blankProgress(rows, hidden, revealed, sheet.net)).toEqual({ remaining: 0, total: 11 })
  })
})

describe('kilder i arket', () => {
  test('viser kildens korte navn, ikke id-en, og uten punktum til slutt', () => {
    const [first] = row('hexokinase').sources
    expect(first.source).toBe('lecture-glycolysis')
    expect(first.label).not.toContain('lecture-')
    expect(first.label).toMatch(/Glykolyse/)
    expect(first.label.endsWith('.')).toBe(false)
    expect(first.citation).toBeTruthy()
  })

  test('sourceLabel fjerner punktum og luft til slutt', () => {
    expect(sourceLabel('Forelesning «X», høsten 2026.')).toBe('Forelesning «X», høsten 2026')
    expect(sourceLabel('  Bok, 6. utg. \n')).toBe('Bok, 6. utg')
    expect(sourceLabel('lecture-x')).toBe('lecture-x')
  })
})

describe('tallformat', () => {
  test('norsk desimalkomma og ekte minustegn', () => {
    expect(formatCount(2)).toBe('2')
    expect(formatCount(0.5)).toBe('0,5')
    expect(formatSigned(2)).toBe('+2')
    expect(formatSigned(-2)).toBe('−2')
    expect(formatDeltaG(-18.5)).toBe('−18,5 kJ/mol')
    expect(formatDeltaG(1.7)).toBe('+1,7 kJ/mol')
  })
})

describe('merket «Ikke fra forelesning» på reversibiliteten', () => {
  // Sitratsyntase: enveispil i forelesningen (s. 20). Isocitratdehydrogenase: figuren har
  // likevektspiler, i strid med innholdet. Suksinatdehydrogenase og fumarase: enveispil, i
  // strid med innholdet. Feltet i raden følger `reversibleInLecture` i innholdet.
  const tca = buildRows(graph, 'tca-cycle')
  const inLecture = (id: string) => tca.find((r) => r.reactionId === id)?.reversibleInLecture

  test('raden har feltet fra innholdet', () => {
    expect(inLecture('citrate-synthase')).toBe(true)
    expect(inLecture('aconitase')).toBe(true)
    expect(inLecture('alpha-ketoglutarate-dehydrogenase')).toBe(true)
    expect(inLecture('isocitrate-dehydrogenase')).toBe(false)
    expect(inLecture('succinate-dehydrogenase')).toBe(false)
    expect(inLecture('fumarase')).toBe(false)
  })

  test('alle glykolysetrinnene er fra forelesningen', () => {
    expect(rows.every((r) => r.reversibleInLecture)).toBe(true)
  })
})
