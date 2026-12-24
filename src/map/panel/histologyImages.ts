// Egne mikroskopbilder til «I mikroskopet». De ligger i SkoleForelesninger/Histologi/, som ikke er
// i git, så de vises der mappen finnes (lokalt) og mangler ellers uten feil.

const files = import.meta.glob<string>(
  '/SkoleForelesninger/Histologi/*.{jpg,jpeg,png,webp,JPG,JPEG,PNG}',
  { query: '?url', import: 'default', eager: true },
)

/** «em-nucleus-2.jpg» → 2. Filen uten nummer er den første. */
const number = (path: string) => Number(/-(\d+)\.[a-z]+$/i.exec(path)?.[1] ?? 1)

/** Bildene til en innføring: `<id>.jpg`, `<id>-2.jpg` …, i navnerekkefølge. */
export function imagesOf(id: string, all: Readonly<Record<string, string>> = files): string[] {
  const own = new RegExp(`/${id}(-\\d+)?\\.[a-z]+$`, 'i')
  return Object.keys(all)
    .filter((path) => own.test(path))
    .sort((a, b) => number(a) - number(b))
    .map((path) => all[path])
}
