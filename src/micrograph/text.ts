// Tekstene ved bildene av ekte snitt. Alt faglig kommer fra content/micrographs/.
export const MICROGRAPH_UI = {
  /** Bildet mens man blir spurt: tittelen ville røpet svaret. */
  asked: 'Mikroskopbilde av et ekte snitt',
  photo: (title: string) => `Mikroskopbilde: ${title}`,
  enlarge: (alt: string) => `${alt}. Vis større`,
  dialog: 'Mikroskopbilde i stor visning',
  close: 'Lukk',
  choose: 'Flere bilder',
  pick: (n: number, of: number) => `Bilde ${n} av ${of}`,
  source: 'Kilde:',
  localOnly: 'Bildene av ekte snitt vises bare når kartet kjøres lokalt.',
} as const
