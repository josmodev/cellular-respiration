// Notatene (`note`) står i panelet for studenten. De skal være vanlig norsk tekst: ingen
// id-er fra innholdet (fatty-acyl-coa), og ingen skjemafelt skrevet ut («reversible er satt
// til true»). Kommentarer (#) i YAML-filene er for oss og kan nevne begge deler.
import { describe, expect, test } from 'vitest'
import { loadGraph } from '../src/model/load'

const { graph } = loadGraph()

/** Alle notater i et objekt, med stien dit. */
function notesIn(value: unknown, path: string, out: { path: string; text: string }[]): void {
  if (Array.isArray(value)) {
    value.forEach((item, i) => notesIn(item, `${path}[${i}]`, out))
    return
  }
  if (value === null || typeof value !== 'object') return
  for (const [key, child] of Object.entries(value)) {
    if ((key === 'note' || key === 'notes') && typeof child === 'string') {
      out.push({ path: `${path}.${key}`, text: child })
    } else {
      notesIn(child, `${path}.${key}`, out)
    }
  }
}

const notes: { path: string; text: string }[] = []
for (const [kind, entries] of [
  ['reaction', graph.reactions],
  ['metabolite', graph.metabolites],
  ['enzyme', graph.enzymes],
  ['pathway', graph.pathways],
] as const) {
  for (const [id, entry] of entries) notesIn(entry, `${kind}:${id}`, notes)
}

/** Teksten utenom sitatene («…»): forelesningen siteres på engelsk, med bindestreker. */
function unquoted(text: string): string {
  return text.replace(/«[^»]*»/g, '«»')
}

/** Id-er med bindestrek. Id-er uten (atp, nadh) er også vanlige forkortelser i teksten. */
const ids = new Set(
  [graph.reactions, graph.metabolites, graph.enzymes, graph.pathways].flatMap((entries) =>
    [...entries.keys()].filter((id) => id.includes('-')),
  ),
)

describe('notatene i panelet', () => {
  test('det finnes notater å sjekke', () => {
    expect(notes.length).toBeGreaterThan(100)
  })

  test('ingen skjemafelt, filnavn eller id-er nevnt', () => {
    const bad = notes.filter(({ text }) =>
      /\breversible\s+er\b|\b(true|false|carbons)\b|`|\bid(-en|-er|-ene)?\b|\b(content|layout)\/|\.yaml\b/.test(
        unquoted(text),
      ),
    )
    expect(bad.map(({ path, text }) => `${path}: ${text.slice(0, 80)}`)).toEqual([])
  })

  test('ingen id-er fra innholdet', () => {
    const bad = notes.flatMap(({ path, text }) =>
      (unquoted(text).match(/[a-z0-9]+(?:-[a-z0-9]+)+/g) ?? [])
        .filter((token) => ids.has(token))
        .map((token) => `${path}: ${token}`),
    )
    expect(bad).toEqual([])
  })
})
