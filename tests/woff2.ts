// Leser tegntabellen (cmap) i en WOFF2-fil, så tests/fonts.test.ts kan sjekke hvilke tegn
// en fontfil faktisk har. WOFF2 er et tabellkatalog fulgt av én Brotli-strøm med alle
// tabellene etter hverandre; cmap lagres alltid uendret i strømmen.
// Formatet: https://www.w3.org/TR/WOFF2/ (5.1 og 5.2) og OpenType «cmap» (format 4 og 12).
import { brotliDecompressSync } from 'node:zlib'

// Rekkefølgen i WOFF2-spesifikasjonens tabell over kjente tabellnavn (indeks 0–62).
const KNOWN_TAGS = (
  'cmap head hhea hmtx maxp name OS/2 post cvt  fpgm glyf loca prep CFF  VORG EBDT EBLC gasp ' +
  'hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL ' +
  'SVG  sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx ' +
  'opbd prop trak Zapf Silf Glat Gloc Feat Sill'
)
  .match(/.{4}\s?/g)!
  .map((tag) => tag.slice(0, 4))

interface Entry {
  tag: string
  length: number
}

/** Tabellene i den dekomprimerte strømmen, i rekkefølge, med lengden de har der. */
function directory(view: DataView): { entries: Entry[]; dataStart: number; compressed: number } {
  if (view.getUint32(0) !== 0x774f4632) throw new Error('Ikke en WOFF2-fil')
  const numTables = view.getUint16(12)
  const compressed = view.getUint32(20)
  let at = 48
  const base128 = (): number => {
    let value = 0
    for (let i = 0; i < 5; i++) {
      const byte = view.getUint8(at++)
      value = value * 128 + (byte & 0x7f)
      if (!(byte & 0x80)) return value
    }
    throw new Error('Ugyldig UIntBase128')
  }
  const entries: Entry[] = []
  for (let i = 0; i < numTables; i++) {
    const flags = view.getUint8(at++)
    let tag: string
    if ((flags & 0x3f) === 63) {
      tag = String.fromCharCode(...[0, 1, 2, 3].map((k) => view.getUint8(at + k)))
      at += 4
    } else tag = KNOWN_TAGS[flags & 0x3f]
    const version = flags >> 6
    const origLength = base128()
    // glyf og loca er transformert med versjon 0, alle andre med en versjon som ikke er 0.
    const transformed = tag === 'glyf' || tag === 'loca' ? version === 0 : version !== 0
    const length = transformed ? base128() : origLength
    entries.push({ tag, length })
  }
  return { entries, dataStart: at, compressed }
}

function cmapCodepoints(cmap: DataView): Set<number> {
  const count = cmap.getUint16(2)
  const subtables: { platform: number; encoding: number; offset: number }[] = []
  for (let i = 0; i < count; i++) {
    subtables.push({
      platform: cmap.getUint16(4 + i * 8),
      encoding: cmap.getUint16(6 + i * 8),
      offset: cmap.getUint32(8 + i * 8),
    })
  }
  // Windows Unicode full (3, 10) foran BMP (3, 1).
  const pick =
    subtables.find((s) => s.platform === 3 && s.encoding === 10) ??
    subtables.find((s) => s.platform === 3 && s.encoding === 1)
  if (!pick) throw new Error('Fant ingen Unicode-tegntabell')
  const at = pick.offset
  const format = cmap.getUint16(at)
  const out = new Set<number>()
  if (format === 12) {
    const groups = cmap.getUint32(at + 12)
    for (let g = 0; g < groups; g++) {
      const start = cmap.getUint32(at + 16 + g * 12)
      const end = cmap.getUint32(at + 20 + g * 12)
      const glyph = cmap.getUint32(at + 24 + g * 12)
      for (let c = start; c <= end; c++) if (glyph + (c - start) !== 0) out.add(c)
    }
    return out
  }
  if (format !== 4) throw new Error(`Tegntabell i format ${format} støttes ikke`)
  const segX2 = cmap.getUint16(at + 6)
  const ends = at + 14
  const starts = ends + segX2 + 2
  const deltas = starts + segX2
  const ranges = deltas + segX2
  for (let s = 0; s < segX2 / 2; s++) {
    const end = cmap.getUint16(ends + s * 2)
    const start = cmap.getUint16(starts + s * 2)
    const delta = cmap.getInt16(deltas + s * 2)
    const rangeAt = ranges + s * 2
    const rangeOffset = cmap.getUint16(rangeAt)
    for (let c = start; c <= end && c !== 0xffff; c++) {
      let glyph: number
      if (rangeOffset === 0) glyph = (c + delta) & 0xffff
      else {
        const raw = cmap.getUint16(rangeAt + rangeOffset + (c - start) * 2)
        glyph = raw === 0 ? 0 : (raw + delta) & 0xffff
      }
      if (glyph !== 0) out.add(c)
    }
  }
  return out
}

/** Kodepunktene fontfilen har et tegn for. */
export function woff2Codepoints(file: Uint8Array): Set<number> {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength)
  const { entries, dataStart, compressed } = directory(view)
  const data = brotliDecompressSync(file.subarray(dataStart, dataStart + compressed))
  let offset = 0
  for (const entry of entries) {
    if (entry.tag === 'cmap') {
      return cmapCodepoints(new DataView(data.buffer, data.byteOffset + offset, entry.length))
    }
    offset += entry.length
  }
  throw new Error('Fant ingen cmap-tabell')
}
