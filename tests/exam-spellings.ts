// Eksamens ordbruk (SPEC 6.3, «Eksamens ordbruk som godkjente skrivemåter»): formene
// eksamensprofilen ber om at godtas når navn skrives inn. Her står bare skrivemåtene
// spesifikasjonen og eksamensprofilens TERM-notater nevner, ikke fagstoff. Sjekken legger ikke til noe: den lister hvilke
// former som ikke godtas ennå (verken som navn, forkortelse eller `aliases`).
import type { Graph } from '../src/model/graph'
import type { Name } from '../src/model/schema'
import { matchesName } from '../src/quiz/mapquiz'

export interface SpellingGroup {
  /** Formene slik spesifikasjonen skriver dem. */
  label: string
  /** Finner navn der en av formene står. */
  find: RegExp
  /** Formene som skal godtas, satt inn der `find` traff. */
  forms: readonly string[]
}

export const EXAM_SPELLINGS: readonly SpellingGroup[] = [
  { label: 'frikopler/frikobler', find: /friko[pb]l/i, forms: ['frikopl', 'frikobl'] },
  { label: 'succinyl/suksinyl', find: /su(?:cc|ks)inyl/i, forms: ['succinyl', 'suksinyl'] },
  {
    label: 'adenylat-/adenylyl-/adenylsyklase',
    find: /adenyl(?:at|yl)?-?syklase/i,
    forms: ['adenylatsyklase', 'adenylylsyklase', 'adenylsyklase'],
  },
  {
    label: 'CAT I/CPT I',
    find: /(?<![A-Za-z])C[AP]T[ -]?(?:I|1)(?![I0-9])/,
    forms: ['CAT I', 'CPT I'],
  },
  // De to under står i eksamensprofilens TERM-notater og i mustKnow om fettsyrer, ikke i
  // SPEC 6.3 (biokjemigjennomgangen av Ø0, m5).
  {
    label: 'CAT II/CPT II',
    find: /(?<![A-Za-z])C[AP]T[ -]?(?:II|2)(?![I0-9])/,
    forms: ['CAT II', 'CPT II'],
  },
  {
    label: 'glykogenfosforylase-kinase/fosforylasekinase',
    find: /(?:glykogen)?fosforylase-?kinase/i,
    forms: ['glykogenfosforylase-kinase', 'fosforylasekinase'],
  },
]

export interface SpellingFinding {
  group: string
  kind: 'enzym' | 'isoenzym' | 'stoff' | 'vei'
  id: string
  /** Navnet formen ble funnet i. */
  found: string
  /** Om formen ble funnet i det norske navnet (eller forkortelsen) eller i et synonym. */
  source: 'navn' | 'synonym'
  /** Skrivemåten som ikke godtas. */
  missing: string
}

export interface SpellingReport {
  findings: SpellingFinding[]
  /** Gruppene der ingen navn i innholdet bruker noen av formene. */
  unmatched: string[]
}

/** Lister formene fra `EXAM_SPELLINGS` som ikke godtas for navnene i innholdet. */
export function missingExamSpellings(graph: Graph): SpellingReport {
  const named: { kind: SpellingFinding['kind']; id: string; name: Name }[] = []
  for (const enzyme of graph.enzymes.values()) {
    named.push({ kind: 'enzym', id: enzyme.id, name: enzyme.name })
    for (const isozyme of enzyme.isozymes) {
      named.push({ kind: 'isoenzym', id: `${enzyme.id}/${isozyme.id}`, name: isozyme.name })
    }
  }
  for (const metabolite of graph.metabolites.values()) {
    named.push({ kind: 'stoff', id: metabolite.id, name: metabolite.name })
  }
  for (const pathway of graph.pathways.values()) {
    named.push({ kind: 'vei', id: pathway.id, name: pathway.name })
  }

  const findings: SpellingFinding[] = []
  const unmatched: string[] = []
  for (const group of EXAM_SPELLINGS) {
    let matched = false
    for (const entry of named) {
      // Det engelske navnet står utenfor: eksamens former er norske skrivemåter. Synonymene
      // (`aliases`) er med, men kan være engelske, så funn fra dem merkes for seg.
      const sources: [string, SpellingFinding['source']][] = [
        [entry.name.nb, 'navn'],
        ...(entry.name.abbr
          ? [[entry.name.abbr, 'navn'] as [string, SpellingFinding['source']]]
          : []),
        ...entry.name.aliases.map((alias): [string, SpellingFinding['source']] => [
          alias,
          'synonym',
        ]),
      ]
      const wanted = new Map<string, { found: string; source: SpellingFinding['source'] }>()
      for (const [text, source] of sources) {
        if (!group.find.test(text)) continue
        matched = true
        for (const form of group.forms) {
          const candidate = text.replace(group.find, form)
          const known = wanted.get(candidate)
          if (!known || (known.source === 'synonym' && source === 'navn')) {
            wanted.set(candidate, { found: text, source })
          }
        }
      }
      for (const [form, origin] of wanted) {
        if (!matchesName(form, entry.name)) {
          findings.push({
            group: group.label,
            kind: entry.kind,
            id: entry.id,
            found: origin.found,
            source: origin.source,
            missing: form,
          })
        }
      }
    }
    if (!matched) unmatched.push(group.label)
  }
  return { findings, unmatched }
}

/** Rapporten som tekstlinjer (markdown), til konsollen og til utskriften av trappen. */
export function formatSpellingReport(report: SpellingReport): string[] {
  const lines: string[] = []
  for (const finding of report.findings) {
    const where =
      finding.source === 'navn'
        ? `navnet i innholdet: «${finding.found}»`
        : `fra synonymet «${finding.found}», som kan være engelsk`
    lines.push(
      `- ${finding.group}: «${finding.missing}» godtas ikke for ${finding.kind} \`${finding.id}\` (${where}).`,
    )
  }
  for (const group of EXAM_SPELLINGS) {
    const found = report.findings.some((finding) => finding.group === group.label)
    if (!found && !report.unmatched.includes(group.label)) {
      lines.push(`- ${group.label}: alle formene godtas der navnene bruker dem.`)
    }
  }
  for (const group of report.unmatched) {
    lines.push(`- ${group}: ingen navn i innholdet bruker noen av formene, så ingenting å sjekke.`)
  }
  return lines
}
