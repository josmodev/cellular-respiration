// Ikonregisteret (design/SPEC.md 1.4). Tegningene ligger som SVG-filer i src/assets/icons/:
//   lucide/  Lucide (ISC, lucide-static 1.77.0), uendret; 24-rute, brukes i 16 og 20 px
//   own/     egne fagtegn i samme 24-rute
//   micro/   egne mikrotegn i 12-rute, for 12 px tekst (merker og støttelinjer)
// Bare innholdet i filene brukes; strek, størrelse og farge settes av Icon.svelte.

/** Generiske ikoner fra Lucide. Krympes aldri under 16 px. */
export const LUCIDE_ICONS = [
  'arrow-right',
  'book-open',
  'box',
  'calculator',
  'calendar',
  'check',
  'chevron-down',
  'chevron-right',
  'circle-check',
  'circle-dashed',
  'circle-plus',
  'diamond',
  'eye',
  'flask-conical',
  'focus',
  'git-fork',
  'graduation-cap',
  'hexagon',
  'info',
  'lightbulb',
  'list-checks',
  'minus',
  'network',
  'plus',
  'presentation',
  'repeat',
  'route',
  'scroll-text',
  'sliders-horizontal',
  'x',
  'zap',
] as const

/** Egne fagtegn i 24-rute. «inhibits» ligner ⊣ og «due» ligner ◷, som teksten bruker. */
export const OWN_ICONS = [
  'due',
  'equilibrium',
  'hub',
  'inhibits',
  'irreversible',
  'mastery',
  'membrane',
  'rate-limiting',
  'reaction',
] as const

/** Egne mikrotegn i 12-rute, for 12 px tekst. */
export const MICRO_ICONS = [
  'addition',
  'checked',
  'draft',
  'hub',
  'irreversible',
  'module-week',
  'place',
  'rate-limiting',
  'spiral',
] as const

export type IconName = (typeof LUCIDE_ICONS)[number] | (typeof OWN_ICONS)[number]
export type MicroIconName = (typeof MICRO_ICONS)[number]

export type IconTag = 'path' | 'circle' | 'rect' | 'line' | 'polyline' | 'polygon' | 'ellipse'

export interface IconNode {
  tag: IconTag
  attrs: Record<string, string>
}

export interface IconDrawing {
  /** Rutenettet tegningen er laget i: 24 eller 12. */
  grid: number
  nodes: IconNode[]
}

const FILES = import.meta.glob<string>('../assets/icons/*/*.svg', {
  query: '?raw',
  import: 'default',
  eager: true,
})

const TAGS = new Set<string>(['path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse'])

/** Elementene i en SVG-fil, uten <svg>-elementet rundt og uten kommentarer. */
export function parseIcon(source: string): IconDrawing {
  const svg = /<svg\b([^>]*)>([\s\S]*)<\/svg>/.exec(source.replace(/<!--[\s\S]*?-->/g, ''))
  if (!svg) throw new Error('Ikke en SVG-fil')
  const viewBox = /viewBox="0 0 (\d+) \1"/.exec(svg[1])
  if (!viewBox) throw new Error('Ikonet må ha et kvadratisk viewBox som starter i 0 0')
  const nodes: IconNode[] = []
  for (const [, tag, rest] of svg[2].matchAll(/<([a-z]+)\b([^>]*?)\/?>/g)) {
    if (!TAGS.has(tag)) throw new Error(`Elementet <${tag}> støttes ikke i ikoner`)
    const attrs: Record<string, string> = {}
    for (const [, key, value] of rest.matchAll(/([a-zA-Z][\w:-]*)="([^"]*)"/g)) attrs[key] = value
    nodes.push({ tag: tag as IconTag, attrs })
  }
  return { grid: Number(viewBox[1]), nodes }
}

function load(folder: string, names: readonly string[]): Record<string, IconDrawing> {
  const out: Record<string, IconDrawing> = {}
  for (const name of names) {
    const source = FILES[`../assets/icons/${folder}/${name}.svg`]
    if (source === undefined) throw new Error(`Mangler ikonfilen ${folder}/${name}.svg`)
    out[name] = parseIcon(source)
  }
  return out
}

export const ICONS = {
  ...load('lucide', LUCIDE_ICONS),
  ...load('own', OWN_ICONS),
} as Record<IconName, IconDrawing>

export const MICRO = load('micro', MICRO_ICONS) as Record<MicroIconName, IconDrawing>

/** Filene som finnes, som «mappe/navn», så testene kan sjekke at registeret er komplett. */
export const ICON_FILES = Object.keys(FILES)
  .map((path) => path.replace('../assets/icons/', '').replace(/\.svg$/, ''))
  .sort()
