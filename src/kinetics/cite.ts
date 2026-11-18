// Sidehenvisninger samlet til én ryddig liste: «s. 10–11», «s. 18–21» og «s. 18–19»
// blir «s. 10–11, 18–21». Rene funksjoner.

interface PageRange {
  from: number
  to: number
}

const PAGES = /^s\.\s*(\d+)(?:\s*[–-]\s*(\d+))?$/

function parsePages(loc: string): PageRange | null {
  const match = PAGES.exec(loc.trim())
  if (!match) return null
  const from = Number(match[1])
  const to = match[2] === undefined ? from : Number(match[2])
  return to >= from ? { from, to } : null
}

/**
 * Sorterer sidehenvisninger og slår sammen dem som overlapper. Henvisninger som ikke er
 * sider («lysbilde 3», «tabell 2») beholdes uendret, etter sidene. Første side får «s.»
 * foran, resten bare tallene.
 */
export function mergeLocs(locs: readonly string[]): string[] {
  const ranges: PageRange[] = []
  const other: string[] = []
  for (const loc of locs) {
    const range = parsePages(loc)
    if (range) ranges.push(range)
    else if (loc.trim() !== '' && !other.includes(loc.trim())) other.push(loc.trim())
  }
  ranges.sort((a, b) => a.from - b.from || a.to - b.to)
  const merged: PageRange[] = []
  for (const range of ranges) {
    const last = merged[merged.length - 1]
    if (last && range.from <= last.to) last.to = Math.max(last.to, range.to)
    else merged.push({ ...range })
  }
  const pages = merged.map(({ from, to }, index) => {
    const text = from === to ? String(from) : `${from}–${to}`
    return index === 0 ? `s. ${text}` : text
  })
  return [...pages, ...other]
}
