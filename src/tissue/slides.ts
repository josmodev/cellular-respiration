// Lenkene til UiOs digitale snitt. De har en tilgangsnøkkel i adressen og ligger derfor bare i
// SkoleForelesninger/Histologi/lenker.md, som ikke er i git. Filen leses bare av `npm run dev`:
// et bygg tar den aldri med, heller ikke når det gjøres på maskinen der filen ligger.

export interface SlideLink {
  number: number
  name: string
  url: string
}

/** Linjer på formen «- Snitt 9, galleblære I, kurs 3: https://…». Andre linjer hoppes over. */
export function parseSlideLinks(text: string): SlideLink[] {
  return [...text.matchAll(/^- Snitt (\d+), (.+?), kurs \d+: (https:\/\/\S+)$/gm)].map((m) => ({
    number: Number(m[1]),
    name: m[2],
    url: m[3],
  }))
}

const files: Record<string, string> = import.meta.env.DEV
  ? import.meta.glob<string>('/SkoleForelesninger/Histologi/lenker.md', {
      query: '?raw',
      import: 'default',
      eager: true,
    })
  : {}

export const SLIDE_LINKS: readonly SlideLink[] = Object.values(files).flatMap(parseSlideLinks)
