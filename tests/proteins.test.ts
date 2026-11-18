// Tester for 3D-strukturene: skjema, laster, regler mot resten av innholdet, hjelperne
// til visningen, og de ekte oppslagene i proteins/.
//
// Testene går ikke på nettet. At oppføringene faktisk finnes hos RCSB og AlphaFold DB, og
// at kjeder og ligander stemmer, er kontrollert for hånd og med nettleser da oppslagene
// ble gjort (se docs/proteinstrukturer.md).
import { describe, expect, test, vi } from 'vitest'
import { buildFromFiles, loadGraph } from '../src/model/load'
import {
  cameraKeyAction,
  type CameraPose,
  distance,
  dolly,
  KEY_ROTATE_STEP,
  orbit,
} from '../src/protein/camera'
import { fetchModel } from '../src/protein/fetch'
import {
  alphaFoldApiUrl,
  alphaFoldEntryUrl,
  availableSources,
  chainCountLabel,
  classifyLoadError,
  EXACT_SURFACE_MAX_ATOMS,
  formatCount,
  formatDecimal,
  formatResolution,
  hexColor,
  httpErrorKind,
  isAbort,
  LOAD_ERROR_TEXT,
  modelFacts,
  parseCssColor,
  pickAlphaFoldFile,
  ProteinLoadError,
  rangeLabel,
  rcsbCoordinateUrl,
  rcsbEntryUrl,
  sourceLink,
  surfaceKind,
  ViewerSlots,
} from '../src/protein/helpers'
import {
  buildProteins,
  formatProteinProblem,
  indexProteins,
  loadProteins,
  resolveEnzymeId,
  validateProteins,
} from '../src/protein/load'
import { ProteinEntry, UNIPROT_PATTERN } from '../src/protein/schema'

/* ---------- fikstur: oppdiktet innhold, ingen ekte biokjemi ---------- */

const CONTENT = {
  'content/sources.yaml': `
- { id: test-db, kind: database, citation: Oppdiktet database }
`,
  'content/compartments.yaml': `
- { id: room, name: { nb: rom, en: room }, kind: space }
`,
  'content/metabolites.yaml': `
- { id: a, name: { nb: a, en: a }, kind: main }
- { id: b, name: { nb: b, en: b }, kind: main }
- { id: signal-x, name: { nb: signal x, en: signal x }, kind: signal }
`,
  'content/enzymes.yaml': `
- id: a-to-b-enzyme
  name: { nb: testenzym, en: test enzyme }
  kind: enzyme
  isozymes:
    - { id: iso-1, name: { nb: isoform 1, en: isoform 1 }, tissues: [], properties: Oppdiktet. }
  review: { status: draft }
`,
  'content/reactions.yaml': `
- id: a-to-b
  name: { nb: a til b, en: a to b }
  enzyme: a-to-b-enzyme
  compartment: room
  participants:
    - { m: a, side: in, role: main }
    - { m: b, side: out, role: main }
  reversible: true
  core: { oneLiner: Oppdiktet. }
  review: { status: draft }
`,
}

const { graph: testGraph } = buildFromFiles(CONTENT)

/** En gyldig innføring. Testene bytter ut ett felt om gangen. */
function entry(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'test-protein',
    target: { enzyme: 'a-to-b-enzyme' },
    name: { nb: 'testprotein', en: 'test protein' },
    components: [{ label: 'kjede', gene: 'TST1', uniprot: 'P12345', chains: ['A', 'B'] }],
    pdb: {
      id: '1ABC',
      method: 'x-ray',
      resolution: 1.9,
      organism: 'Homo sapiens',
      assembly: '1',
      chainCount: 2,
      verifiedAt: 'https://www.rcsb.org/structure/1ABC',
    },
    caption: 'Oppdiktet.',
    review: { status: 'draft', note: 'Ikke fra forelesning: oppdiktet.' },
    ...overrides,
  }
}

const parse = (raw: Record<string, unknown>) => ProteinEntry.safeParse(raw)
const messages = (raw: Record<string, unknown>) => {
  const result = parse(raw)
  return result.success ? [] : result.error.issues.map((issue) => issue.path.join('.'))
}

/* ---------- skjema ---------- */

describe('skjema for proteinstrukturer', () => {
  test('en fullstendig innføring er gyldig', () => {
    const result = parse(
      entry({
        alphafold: {
          uniprot: 'P12345',
          organism: 'Homo sapiens',
          verifiedAt: 'https://alphafold.ebi.ac.uk/entry/P12345',
        },
        ligands: [{ comp: 'ATP', name: { nb: 'ATP', en: 'ATP' }, role: 'substrate' }],
        highlights: [{ id: 'site', label: 'Sete', ranges: [{ chain: 'A', from: 10, to: 12 }] }],
      }),
    )
    expect(result.success).toBe(true)
  })

  test.each([
    ['1abc', 'små bokstaver'],
    ['ABCD', 'første tegn er ikke et siffer'],
    ['1AB', 'for kort'],
    ['0ABC', 'begynner på 0'],
  ])('PDB-id «%s» avvises (%s)', (id) => {
    expect(messages(entry({ pdb: { ...(entry().pdb as object), id } }))).toContain('pdb.id')
  })

  test.each(['P19367', 'O75390', 'Q9P2R7', 'A0A024R161'])('UniProt «%s» godtas', (acc) => {
    expect(UNIPROT_PATTERN.test(acc)).toBe(true)
  })

  test.each(['p19367', 'P1936', 'HK1', '1CZA', 'AF-P19367-F1'])('UniProt «%s» avvises', (acc) => {
    expect(UNIPROT_PATTERN.test(acc)).toBe(false)
  })

  test('minst én av pdb og alphafold må finnes', () => {
    const { pdb: _pdb, ...withoutModel } = entry()
    void _pdb
    expect(parse(withoutModel).success).toBe(false)
  })

  test('røntgen og kryo-EM krever oppløsning, NMR gjør ikke', () => {
    const pdb = entry().pdb as Record<string, unknown>
    const { resolution: _resolution, ...noResolution } = pdb
    void _resolution
    expect(parse(entry({ pdb: noResolution })).success).toBe(false)
    expect(parse(entry({ pdb: { ...noResolution, method: 'nmr' } })).success).toBe(true)
  })

  test('target er enten enzym eller metabolitt', () => {
    expect(parse(entry({ target: {} })).success).toBe(false)
    expect(parse(entry({ target: { enzyme: 'x', metabolite: 'y' } })).success).toBe(false)
    expect(parse(entry({ target: { metabolite: 'y', isozymes: ['z'] } })).success).toBe(false)
    expect(parse(entry({ target: { metabolite: 'y' } })).success).toBe(true)
  })

  test('en utheving må peke på en kjede som står i components', () => {
    const highlights = [{ id: 'site', label: 'Sete', ranges: [{ chain: 'Z', from: 1, to: 2 }] }]
    expect(messages(entry({ highlights }))).toContain('highlights.0.ranges.0.chain')
  })

  test('et område kan ikke slutte før det starter', () => {
    const highlights = [{ id: 'site', label: 'Sete', ranges: [{ chain: 'A', from: 5, to: 4 }] }]
    expect(parse(entry({ highlights })).success).toBe(false)
  })

  test('samme ligand eller utheving kan ikke stå to ganger', () => {
    const ligand = { comp: 'ATP', name: { nb: 'ATP', en: 'ATP' }, role: 'substrate' }
    expect(messages(entry({ ligands: [ligand, ligand] }))).toContain('ligands.1.comp')
    const highlight = { id: 'site', label: 'Sete', ranges: [{ chain: 'A', from: 1, to: 2 }] }
    expect(messages(entry({ highlights: [highlight, highlight] }))).toContain('highlights.1.id')
  })

  test('ligander krever en PDB-oppføring', () => {
    const { pdb: _pdb, ...rest } = entry({
      alphafold: {
        uniprot: 'P12345',
        organism: 'Homo sapiens',
        verifiedAt: 'https://alphafold.ebi.ac.uk/entry/P12345',
      },
      ligands: [{ comp: 'ATP', name: { nb: 'ATP', en: 'ATP' }, role: 'substrate' }],
    })
    void _pdb
    expect(messages(rest)).toContain('pdb')
  })

  test('en feilstavet nøkkel gir feil', () => {
    expect(parse(entry({ capton: 'x' })).success).toBe(false)
  })

  test('status checked krever kilde og dato, som ellers i innholdet', () => {
    expect(parse(entry({ review: { status: 'checked' } })).success).toBe(false)
  })
})

/* ---------- laster ---------- */

const yamlEntry = (id: string, target = '{ enzyme: a-to-b-enzyme }') => `
- id: ${id}
  target: ${target}
  name: { nb: testprotein, en: test protein }
  components:
    - { label: kjede, uniprot: P12345, chains: [A] }
  pdb:
    id: 1ABC
    method: x-ray
    resolution: 2.0
    organism: Homo sapiens
    chainCount: 1
    verifiedAt: https://www.rcsb.org/structure/1ABC
  caption: Oppdiktet.
  review: { status: draft, sources: [{ source: test-db, loc: 1ABC }], note: 'Ikke fra forelesning.' }
`

describe('laster for proteinstrukturer', () => {
  test('leser lister og husker hvilken fil hver innføring står i', () => {
    const result = buildProteins({
      '/proteins/b.yaml': yamlEntry('second'),
      '/proteins/a.yaml': yamlEntry('first'),
    })
    expect(result.problems).toEqual([])
    expect(result.entries.map((e) => e.id)).toEqual(['first', 'second'])
    expect(result.files).toEqual({ first: 'proteins/a.yaml', second: 'proteins/b.yaml' })
  })

  test('en tom fil er lov', () => {
    expect(buildProteins({ '/proteins/a.yaml': '# bare en kommentar\n' })).toEqual({
      entries: [],
      files: {},
      problems: [],
    })
  })

  test('YAML-feil, feil rot og skjemafeil meldes uten å kaste', () => {
    const result = buildProteins({
      '/proteins/a.yaml': 'id: [',
      '/proteins/b.yaml': 'id: not-a-list',
      '/proteins/c.yaml': yamlEntry('ok').replace('id: 1ABC', 'id: abc'),
    })
    expect(result.entries).toEqual([])
    expect(result.problems.map((p) => p.code)).toEqual(['yaml-syntax', 'wrong-root', 'schema'])
    expect(result.problems[2]).toMatchObject({
      file: 'proteins/c.yaml',
      entry: 'ok',
      path: 'pdb.id',
    })
    expect(formatProteinProblem(result.problems[2])).toMatch(/^proteins\/c\.yaml › ok › pdb\.id: /)
  })

  test('samme id to ganger er en feil, og den første beholdes', () => {
    const result = buildProteins({
      '/proteins/a.yaml': yamlEntry('same'),
      '/proteins/b.yaml': yamlEntry('same'),
    })
    expect(result.entries).toHaveLength(1)
    expect(result.problems).toHaveLength(1)
    expect(result.problems[0]).toMatchObject({ code: 'duplicate-id', file: 'proteins/b.yaml' })
  })
})

/* ---------- regler mot resten av innholdet ---------- */

describe('validering mot innholdet', () => {
  const load = (yaml: string) => buildProteins({ '/proteins/a.yaml': yaml }).entries

  test('en innføring som peker på et enzym som finnes, er i orden', () => {
    expect(validateProteins(load(yamlEntry('ok')), testGraph)).toEqual([])
  })

  test('et enzym som ikke finnes ennå er en advarsel, ikke en feil', () => {
    const problems = validateProteins(load(yamlEntry('later', '{ enzyme: not-yet }')), testGraph)
    expect(problems).toHaveLength(1)
    expect(problems[0]).toMatchObject({
      severity: 'warning',
      code: 'target-missing',
      entry: 'later',
    })
    expect(formatProteinProblem(problems[0])).toMatch(/^advarsel: later › target\.enzyme: /)
  })

  test('reaksjonens id godtas som reserve for enzymets id', () => {
    const entries = load(yamlEntry('via-reaction', '{ enzyme: a-to-b, isozymes: [iso-1] }'))
    expect(resolveEnzymeId(testGraph, entries[0].target)).toBe('a-to-b-enzyme')
    expect(validateProteins(entries, testGraph)).toEqual([])
    expect(indexProteins(entries, testGraph).byEnzyme.get('a-to-b-enzyme')).toEqual(entries)
  })

  test('ukjent isoform, metabolitt og kilde er feil', () => {
    const entries = [
      ...load(yamlEntry('bad-isozyme', '{ enzyme: a-to-b-enzyme, isozymes: [nope] }')),
      ...load(yamlEntry('bad-metabolite', '{ metabolite: nope }')),
      ...load(yamlEntry('bad-source').replace('source: test-db', 'source: nope')),
    ]
    expect(validateProteins(entries, testGraph).map((p) => [p.severity, p.code, p.entry])).toEqual([
      ['error', 'unknown-isozyme', 'bad-isozyme'],
      ['error', 'unknown-metabolite', 'bad-metabolite'],
      ['error', 'unknown-source', 'bad-source'],
    ])
  })

  test('oppslaget finner strukturer for enzymer og metabolitter, og hopper over ukjente', () => {
    const entries = [
      ...load(yamlEntry('for-enzyme')),
      ...load(yamlEntry('for-signal', '{ metabolite: signal-x }')),
      ...load(yamlEntry('pending', '{ enzyme: not-yet }')),
    ]
    const index = indexProteins(entries, testGraph)
    expect(index.byEnzyme.get('a-to-b-enzyme')?.map((e) => e.id)).toEqual(['for-enzyme'])
    expect(index.byMetabolite.get('signal-x')?.map((e) => e.id)).toEqual(['for-signal'])
    expect(index.byEnzyme.has('not-yet')).toBe(false)
  })
})

/* ---------- det ekte innholdet ---------- */

describe('proteinstrukturene i repoet', () => {
  const { graph } = loadGraph()
  const { entries, problems } = loadProteins()
  const validation = validateProteins(entries, graph)
  const byId = new Map(entries.map((e) => [e.id, e]))

  /**
   * Enzymer som er slått opp før veien er lagt inn. PDH og sitronsyresyklusen er bygget,
   * så listen er tom: en skrivefeil i en enzym-id gir rød test i stedet for en stille
   * advarsel.
   */
  const MAY_BE_MISSING = new Set<string>()

  /** Enzymene i PDH-komplekset, sitronsyresyklusen og anaplerosen. */
  const PDH_AND_TCA = [
    'pyruvate-dehydrogenase-enzyme',
    'citrate-synthase-enzyme',
    'aconitase-enzyme',
    'isocitrate-dehydrogenase-enzyme',
    'alpha-ketoglutarate-dehydrogenase-enzyme',
    'succinyl-coa-synthetase-enzyme',
    'succinate-dehydrogenase-enzyme',
    'fumarase-enzyme',
    'malate-dehydrogenase-enzyme',
    'pyruvate-carboxylase-enzyme',
  ]

  test('filene leses uten feil', () => {
    expect(problems.map(formatProteinProblem)).toEqual([])
    expect(entries.length).toBeGreaterThan(0)
  })

  test('ingen feil mot resten av innholdet', () => {
    const errors = validation.filter((p) => p.severity === 'error')
    expect(errors.map(formatProteinProblem)).toEqual([])
  })

  test('advarsler gjelder bare enzymer i veier som ikke er lagt inn ennå', () => {
    const unexpected = validation
      .filter((p) => p.severity === 'warning')
      .map((p) => byId.get(p.entry ?? '')?.target.enzyme)
      .filter((id) => id === undefined || !MAY_BE_MISSING.has(id))
    expect(unexpected).toEqual([])
  })

  test('alt er utkast, og ingenting utgir seg for å være forelesningsstoff', () => {
    for (const e of entries) {
      expect(e.review.status, e.id).toBe('draft')
      expect(e.review.note, e.id).toMatch(/^Ikke fra forelesning/)
    }
  })

  test('hver innføring viser til databasene den er slått opp i', () => {
    for (const e of entries) {
      const refs = e.review.sources.map((ref) => `${ref.source}:${ref.loc ?? ''}`)
      if (e.pdb) expect(refs, e.id).toContain(`rcsb-pdb:${e.pdb.id}`)
      for (const component of e.components) {
        if (component.uniprot) expect(refs, e.id).toContain(`uniprot:${component.uniprot}`)
      }
    }
  })

  test('lenkene som opplysningene er kontrollert mot, stemmer med id-ene', () => {
    for (const e of entries) {
      if (e.pdb) expect(e.pdb.verifiedAt, e.id).toBe(rcsbEntryUrl(e.pdb.id))
      if (e.alphafold) {
        expect(e.alphafold.verifiedAt, e.id).toBe(alphaFoldEntryUrl(e.alphafold.uniprot))
      }
    }
  })

  test('kjedene er ført opp én gang, og antallet rommer dem', () => {
    for (const e of entries) {
      const chains = e.components.flatMap((component) => component.chains)
      expect(new Set(chains).size, e.id).toBe(chains.length)
      if (e.pdb) expect(e.pdb.chainCount, e.id).toBeGreaterThanOrEqual(chains.length)
    }
  })

  test('en AlphaFold-modell for et annet protein enn kjedene krever en forklaring', () => {
    for (const e of entries) {
      if (!e.alphafold) continue
      const own = e.components.some((component) => component.uniprot === e.alphafold?.uniprot)
      if (own) continue
      // Homolog fra en annen art: den eksperimentelle strukturen er ikke human.
      expect(e.pdb?.organism, e.id).not.toBe(e.alphafold.organism)
      expect(e.pdb?.note, e.id).toBeTruthy()
    }
  })

  test('en struktur fra en annen art enn menneske sier det i merknaden', () => {
    for (const e of entries) {
      if (!e.pdb || e.pdb.organism === 'Homo sapiens') continue
      expect(e.pdb.note, e.id).toContain(e.pdb.organism)
    }
  })

  test('hvert enzym i glykolysen og hvert hormon har minst én struktur', () => {
    const index = indexProteins(entries, graph)
    for (const enzymeId of [
      'hexokinase-enzyme',
      'phosphoglucose-isomerase-enzyme',
      'pfk1-enzyme',
      'aldolase-enzyme',
      'triose-phosphate-isomerase-enzyme',
      'gapdh-enzyme',
      'phosphoglycerate-kinase-enzyme',
      'phosphoglycerate-mutase-enzyme',
      'enolase-enzyme',
      'pyruvate-kinase-enzyme',
      'lactate-dehydrogenase-enzyme',
    ]) {
      expect(index.byEnzyme.get(enzymeId)?.length ?? 0, enzymeId).toBeGreaterThan(0)
    }
    for (const hormone of ['insulin', 'glucagon']) {
      expect(index.byMetabolite.get(hormone)?.length ?? 0, hormone).toBeGreaterThan(0)
    }
  })

  test('PDH-komplekset, sitronsyresyklusen og pyruvatkarboksylase er slått opp, og enzymene finnes', () => {
    const index = indexProteins(entries, graph)
    for (const id of PDH_AND_TCA) {
      expect(graph.enzymes.has(id), id).toBe(true)
      expect(index.byEnzyme.get(id)?.length ?? 0, id).toBeGreaterThan(0)
    }
    // Ingen advarsler igjen: alle enzymene strukturene peker på, finnes i innholdet.
    expect(validation.filter((p) => p.severity === 'warning')).toEqual([])
  })

  test('strukturen av suksinatdehydrogenase vises for begge reaksjonene til enzymet', () => {
    // Trinn 6 i sitronsyresyklusen og kompleks II i elektrontransportkjeden deler ett enzym.
    const index = indexProteins(entries, graph)
    for (const reactionId of ['succinate-dehydrogenase', 'complex-ii']) {
      const enzymeId = graph.reactions.get(reactionId)?.enzyme
      expect(enzymeId, reactionId).toBe('succinate-dehydrogenase-enzyme')
      expect(index.byEnzyme.get(enzymeId ?? '')?.length ?? 0, reactionId).toBeGreaterThan(0)
    }
  })
})

/* ---------- hjelpere ---------- */

describe('kilder og lenker', () => {
  const full = ProteinEntry.parse(
    entry({
      alphafold: {
        uniprot: 'P12345',
        organism: 'Homo sapiens',
        verifiedAt: 'https://alphafold.ebi.ac.uk/entry/P12345',
      },
    }),
  )

  test('adressene bygges fra id-ene', () => {
    expect(rcsbCoordinateUrl('1CZA')).toBe('https://models.rcsb.org/1cza.bcif')
    expect(rcsbEntryUrl('1cza')).toBe('https://www.rcsb.org/structure/1CZA')
    expect(alphaFoldApiUrl('P19367')).toBe('https://alphafold.ebi.ac.uk/api/prediction/P19367')
    expect(alphaFoldEntryUrl('P19367')).toBe('https://alphafold.ebi.ac.uk/entry/P19367')
  })

  test('den eksperimentelle strukturen kommer først', () => {
    expect(availableSources(full)).toEqual(['pdb', 'alphafold'])
    expect(sourceLink(full, 'pdb')).toEqual({
      id: '1ABC',
      url: 'https://www.rcsb.org/structure/1ABC',
    })
    expect(sourceLink(full, 'alphafold')?.id).toBe('AF-P12345-F1')
  })

  test('faktalinjen bruker desimalkomma og norske ord', () => {
    expect(modelFacts(full, 'pdb')).toEqual([
      'røntgenkrystallografi (X-ray)',
      '1,9\u00a0Å',
      'Homo sapiens',
      '2 kjeder',
    ])
    expect(modelFacts(full, 'alphafold')[0]).toMatch(/ikke målt/)
    expect(formatResolution(2.845)).toMatch(/^2,8[45]\u00a0Å$/)
    expect(formatDecimal(95.44)).toBe('95,44')
    expect(formatCount(105600)).toMatch(/^105\s600$/)
    expect(chainCountLabel(1)).toBe('1 kjede')
    expect(chainCountLabel(60)).toBe('60 kjeder')
    expect(rangeLabel({ chain: 'A', from: 6, to: 11 })).toBe('A 6–11')
    expect(rangeLabel({ chain: 'O', from: 152, to: 152 })).toBe('O 152')
  })

  test('svaret fra AlphaFold DB: riktig modell, og bare filer på AlphaFolds egen server', () => {
    const response = [
      { entryId: 'AF-P12345-F2', bcifUrl: 'https://alphafold.ebi.ac.uk/files/other.bcif' },
      {
        entryId: 'AF-P12345-F1',
        bcifUrl: 'https://alphafold.ebi.ac.uk/files/AF-P12345-F1-model_v6.bcif',
        cifUrl: 'https://alphafold.ebi.ac.uk/files/AF-P12345-F1-model_v6.cif',
        latestVersion: 6,
        globalMetricValue: 95.44,
      },
    ]
    expect(pickAlphaFoldFile(response, 'P12345')).toEqual({
      url: 'https://alphafold.ebi.ac.uk/files/AF-P12345-F1-model_v6.bcif',
      binary: true,
      version: 6,
      meanPlddt: 95.44,
    })
    // Uten BinaryCIF brukes tekstfilen.
    expect(pickAlphaFoldFile([{ ...response[1], bcifUrl: undefined }], 'P12345')).toMatchObject({
      binary: false,
      url: 'https://alphafold.ebi.ac.uk/files/AF-P12345-F1-model_v6.cif',
    })
    // Et svar som peker et annet sted, brukes ikke.
    for (const url of [
      'https://example.org/files/model.bcif',
      'http://alphafold.ebi.ac.uk/files/model.bcif',
      'https://alphafold.ebi.ac.uk/files/../api/x',
      'https://alphafold.ebi.ac.uk.example.org/files/model.bcif',
    ]) {
      expect(pickAlphaFoldFile([{ entryId: 'AF-P12345-F1', bcifUrl: url }], 'P12345')).toBeNull()
    }
    expect(pickAlphaFoldFile([], 'P12345')).toBeNull()
    expect(pickAlphaFoldFile({ error: 'nope' }, 'P12345')).toBeNull()
  })
})

describe('feil og valg i visningen', () => {
  test('feil sorteres etter årsak', () => {
    expect(classifyLoadError(new ProteinLoadError('not-found'), true)).toBe('not-found')
    expect(classifyLoadError(new TypeError('Failed to fetch'), true)).toBe('network')
    expect(classifyLoadError(new TypeError('Failed to fetch'), false)).toBe('offline')
    expect(classifyLoadError(new Error('rart'), true)).toBe('unknown')
    expect(httpErrorKind(404)).toBe('not-found')
    expect(httpErrorKind(503)).toBe('server')
    expect(isAbort(new DOMException('avbrutt', 'AbortError'))).toBe(true)
    expect(isAbort(new Error('annet'))).toBe(false)
  })

  test('hver feil har en norsk forklaring', () => {
    for (const text of Object.values(LOAD_ERROR_TEXT)) expect(text.length).toBeGreaterThan(20)
    expect(LOAD_ERROR_TEXT.offline).toMatch(/ikke på nett/)
  })

  test('store komplekser får den raske overflaten', () => {
    expect(surfaceKind(EXACT_SURFACE_MAX_ATOMS)).toBe('molecular-surface')
    expect(surfaceKind(EXACT_SURFACE_MAX_ATOMS + 1)).toBe('gaussian-surface')
  })

  test('farger fra stilarket tolkes til tall', () => {
    expect(parseCssColor('rgb(31, 35, 40)')).toBe(0x1f2328)
    expect(parseCssColor('rgb(31 35 40 / 50%)')).toBe(0x1f2328)
    expect(parseCssColor('rgba(255, 255, 255, 0.5)')).toBe(0xffffff)
    expect(parseCssColor('#F2A900')).toBe(0xf2a900)
    expect(parseCssColor('#fff')).toBe(0xffffff)
    expect(parseCssColor('color(srgb 1 0 0.5)')).toBe(0xff0080)
    expect(parseCssColor('var(--surface)')).toBeNull()
    expect(parseCssColor('')).toBeNull()
    expect(hexColor(0x00a9f2)).toBe('#00a9f2')
  })

  test('den eldste visningen lukkes når grensen er nådd', () => {
    const slots = new ViewerSlots(2)
    const closed: string[] = []
    const a = slots.claim(() => closed.push('a'))
    slots.claim(() => closed.push('b'))
    expect(closed).toEqual([])
    slots.claim(() => closed.push('c'))
    expect(closed).toEqual(['a'])
    expect(slots.count).toBe(2)
    // Å gi tilbake en plass som allerede er tatt fra en, gjør ingenting.
    slots.release(a)
    expect(slots.count).toBe(2)
    const d = slots.claim(() => closed.push('d'))
    expect(closed).toEqual(['a', 'b'])
    slots.release(d)
    slots.release(d)
    expect(slots.count).toBe(1)
  })
})

describe('kamera med tastatur', () => {
  const pose: CameraPose = { position: [0, 0, 100], target: [0, 0, 0], up: [0, 1, 0] }
  const close = (a: readonly number[], b: readonly number[]) =>
    a.forEach((value, i) => expect(value).toBeCloseTo(b[i], 6))

  test('dreiing holder avstanden og ser fortsatt på målet', () => {
    const turned = orbit(pose, 0.7, -0.4)
    expect(distance(turned)).toBeCloseTo(100, 6)
    close(turned.target, pose.target)
    // Opp står fortsatt vinkelrett på synsretningen.
    const view = turned.position.map((value, i) => value - turned.target[i])
    expect(view[0] * turned.up[0] + view[1] * turned.up[1] + view[2] * turned.up[2]).toBeCloseTo(
      0,
      6,
    )
  })

  test('en kvart omdreining sidelengs flytter kameraet til siden', () => {
    close(orbit(pose, Math.PI / 2, 0).position, [100, 0, 0])
    close(orbit(pose, -Math.PI / 2, 0).position, [-100, 0, 0])
  })

  test('24 tastetrykk er én hel runde', () => {
    let current = pose
    for (let i = 0; i < 24; i += 1) current = orbit(current, KEY_ROTATE_STEP, 0)
    close(current.position, pose.position)
    close(current.up, pose.up)
  })

  test('vipping flytter kameraet opp eller ned og tar med seg opp-retningen', () => {
    const tilted = orbit(pose, 0, -Math.PI / 2)
    close(tilted.position, [0, 100, 0])
    close(tilted.up, [0, 0, -1])
  })

  test('zoom endrer avstanden og tåler ugyldige verdier', () => {
    expect(distance(dolly(pose, 0.5))).toBeCloseTo(50, 6)
    expect(distance(dolly(pose, 2))).toBeCloseTo(200, 6)
    expect(dolly(pose, 0)).toBe(pose)
    expect(dolly(pose, Number.NaN)).toBe(pose)
    const stuck: CameraPose = { ...pose, position: [0, 0, 0] }
    expect(orbit(stuck, 1, 1)).toBe(stuck)
  })

  test('tastene', () => {
    expect(cameraKeyAction('ArrowLeft')).toEqual({ kind: 'orbit', yaw: -KEY_ROTATE_STEP, pitch: 0 })
    expect(cameraKeyAction('ArrowDown')).toEqual({ kind: 'orbit', yaw: 0, pitch: KEY_ROTATE_STEP })
    expect(cameraKeyAction('+')?.kind).toBe('dolly')
    expect(cameraKeyAction('-')?.kind).toBe('dolly')
    expect(cameraKeyAction('0')).toEqual({ kind: 'reset' })
    expect(cameraKeyAction('a')).toBeNull()
    expect(cameraKeyAction('Tab')).toBeNull()
  })
})

/* ---------- henting ---------- */

describe('henting av koordinater', () => {
  const pdbEntry = ProteinEntry.parse(entry())
  const afEntry = ProteinEntry.parse(
    entry({
      alphafold: {
        uniprot: 'P12345',
        organism: 'Homo sapiens',
        verifiedAt: 'https://alphafold.ebi.ac.uk/entry/P12345',
      },
    }),
  )
  const bytes = new Uint8Array([1, 2, 3])
  const ok = (body: BodyInit) => new Response(body, { status: 200 })

  test('PDB: én forespørsel til RCSB, uten informasjonskapsler og henvisning', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => ok(bytes))
    const model = await fetchModel(pdbEntry, 'pdb', { fetch: fetcher, online: true })
    expect(fetcher).toHaveBeenCalledTimes(1)
    const [url, init] = fetcher.mock.calls[0]
    expect(url).toBe('https://models.rcsb.org/1abc.bcif')
    expect(init).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' })
    expect(model.label).toBe('1ABC')
    expect(model.data).toEqual(bytes)
  })

  test('uten nett sendes ingen forespørsel', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => ok(bytes))
    await expect(
      fetchModel(pdbEntry, 'pdb', { fetch: fetcher, online: false }),
    ).rejects.toMatchObject({ kind: 'offline' })
    expect(fetcher).not.toHaveBeenCalled()
  })

  test('404 og serverfeil får hver sin årsak', async () => {
    const status = (code: number) =>
      fetchModel(pdbEntry, 'pdb', {
        fetch: async () => new Response('', { status: code }),
        online: true,
      })
    await expect(status(404)).rejects.toMatchObject({ kind: 'not-found' })
    await expect(status(500)).rejects.toMatchObject({ kind: 'server' })
  })

  test('AlphaFold: først API-et, så filen det peker på', async () => {
    const file = 'https://alphafold.ebi.ac.uk/files/AF-P12345-F1-model_v6.bcif'
    const fetcher = vi.fn<typeof fetch>(async (input) =>
      String(input).includes('/api/')
        ? ok(JSON.stringify([{ entryId: 'AF-P12345-F1', bcifUrl: file, globalMetricValue: 90.5 }]))
        : ok(bytes),
    )
    const model = await fetchModel(afEntry, 'alphafold', { fetch: fetcher, online: true })
    expect(fetcher.mock.calls.map((call) => call[0])).toEqual([
      'https://alphafold.ebi.ac.uk/api/prediction/P12345',
      file,
    ])
    expect(model).toMatchObject({
      label: 'AF-P12345-F1',
      url: file,
      alphafold: { meanPlddt: 90.5 },
    })
  })

  test('AlphaFold: et svar uten brukbar fil hentes ikke videre', async () => {
    const fetcher = vi.fn<typeof fetch>(async () =>
      ok(JSON.stringify([{ entryId: 'AF-P12345-F1', bcifUrl: 'https://example.org/x.bcif' }])),
    )
    await expect(
      fetchModel(afEntry, 'alphafold', { fetch: fetcher, online: true }),
    ).rejects.toMatchObject({ kind: 'not-found' })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  test('AlphaFold: svar som ikke er JSON, er dårlige data', async () => {
    await expect(
      fetchModel(afEntry, 'alphafold', { fetch: async () => ok('<html>'), online: true }),
    ).rejects.toMatchObject({ kind: 'bad-data' })
  })

  test('en innføring uten den kilden gir «finnes ikke»', async () => {
    await expect(
      fetchModel(pdbEntry, 'alphafold', { fetch: async () => ok(bytes), online: true }),
    ).rejects.toMatchObject({ kind: 'not-found' })
  })

  /** En fetch som aldri svarer, men som avbrytes av signalet slik nettleseren gjør. */
  const hanging: typeof fetch = (_input, init) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () =>
        reject(new DOMException('avbrutt', 'AbortError')),
      )
    })

  test('tidsgrensen meldes som tidsavbrudd', async () => {
    await expect(
      fetchModel(pdbEntry, 'pdb', { fetch: hanging, online: true, timeoutMs: 5 }),
    ).rejects.toMatchObject({ kind: 'timeout' })
  })

  test('avbrudd utenfra er ikke en feil med årsak', async () => {
    const controller = new AbortController()
    const pending = fetchModel(pdbEntry, 'pdb', {
      fetch: hanging,
      online: true,
      signal: controller.signal,
    })
    controller.abort()
    await expect(pending).rejects.toSatisfy(isAbort)
  })
})

/* ---------- 3D-biblioteket skal ikke inn i appens første nedlasting ---------- */

describe('Mol* lastes bare på forespørsel', () => {
  const sources = import.meta.glob<string>('/src/**/*.{ts,svelte}', {
    query: '?raw',
    import: 'default',
    eager: true,
  })

  test('bare src/protein/viewer.ts importerer molstar', () => {
    const importers = Object.entries(sources)
      .filter(([, text]) => /from\s+['"]molstar\/|import\(\s*['"]molstar\//.test(text))
      .map(([path]) => path)
    expect(importers).toEqual(['/src/protein/viewer.ts'])
  })

  test('viewer.ts hentes bare med import(), aldri med en vanlig import av verdier', () => {
    for (const [path, text] of Object.entries(sources)) {
      if (path === '/src/protein/viewer.ts') continue
      // Importlinjene som henter noe fra viewer.ts (hver import står på én linje).
      const lines = text.split('\n').filter((line) => /from\s+['"]\.\/viewer['"]/.test(line))
      for (const line of lines) {
        expect(line.trim(), path).toMatch(/^import type /)
      }
    }
    expect(sources['/src/protein/ProteinViewer.svelte']).toMatch(/import\(['"]\.\/viewer['"]\)/)
  })

  // Se kommentaren i vite.config.ts: listen gjør at `npm run dev` kjenner pakken fra start.
  test('vite.config.ts lister de samme molstar-stiene som viewer.ts importerer', () => {
    const config = import.meta.glob<string>('/vite.config.ts', {
      query: '?raw',
      import: 'default',
      eager: true,
    })['/vite.config.ts']
    const listed = [...config.matchAll(/'(molstar\/[^']+)'/g)].map((match) => match[1]).sort()
    const imported = sources['/src/protein/viewer.ts']
      .split('\n')
      .filter((line) => /^import /.test(line) && !/^import type /.test(line))
      .flatMap((line) => [...line.matchAll(/from '(molstar\/[^']+)'/g)].map((match) => match[1]))
    expect(listed).toEqual([...new Set(imported)].sort())
  })

  // En gruppe i build.rolldownOptions.output.codeSplitting som fanger alt i node_modules,
  // fanger også molstar. Da havner Mol* (3 MB) i en fil som lastes ved oppstart, selv om
  // viewer.ts bare hentes med import(). `tags: ['$initial']` begrenser gruppen til det
  // appen importerer statisk. Målt med `npm run build`: 3 343 kB i vendor uten, 293 kB med.
  test('en chunk-gruppe for node_modules i vite.config.ts tar ikke med Mol*', () => {
    const NODE_MODULES_GROUP = /\{[^{}]*\btest:[^{}]*node_modules[^{}]*\}/g
    const LIMITED = /tags:\s*\[[^\]]*'\$initial'/
    const groupsIn = (text: string) => [...text.matchAll(NODE_MODULES_GROUP)].map((m) => m[0])

    // Mønsteret kjenner igjen en slik gruppe, med og uten begrensningen.
    const open = "groups: [{ name: 'vendor', test: /[\\\\/]node_modules[\\\\/]/ }]"
    const limited = "groups: [{ name: 'vendor', test: /node_modules/, tags: ['$initial'] }]"
    expect(groupsIn(open)).toHaveLength(1)
    expect(groupsIn(open)[0]).not.toMatch(LIMITED)
    expect(groupsIn(limited)[0]).toMatch(LIMITED)

    const config = import.meta.glob<string>('/vite.config.ts', {
      query: '?raw',
      import: 'default',
      eager: true,
    })['/vite.config.ts']
    for (const group of groupsIn(config)) {
      expect(group, "gruppen må ha tags: ['$initial'], ellers lastes Mol* ved oppstart").toMatch(
        LIMITED,
      )
    }
  })

  // Oppslagene (YAML) og visningskortet hentes når et detaljpanel trenger dem.
  test('resten av appen henter src/protein/ med import(), ikke med en vanlig import', () => {
    const outside = Object.entries(sources).filter(([path]) => !path.startsWith('/src/protein/'))
    const offenders = outside
      .filter(([, text]) =>
        text
          .split('\n')
          .some(
            (line) =>
              /from\s+['"](\.\.\/)+protein(\/[^'"]*)?['"]/.test(line) &&
              !/^\s*import type /.test(line),
          ),
      )
      .map(([path]) => path)
    expect(offenders).toEqual([])
    expect(sources['/src/map/panel/ProteinSection.svelte']).toMatch(
      /import\(['"]\.\.\/\.\.\/protein['"]\)/,
    )
  })
})
