// Ren logikk for fargetema: hva brukeren kan velge, og hva valget betyr på skjermen.
// Tilstanden og koblingen mot nettleseren ligger i theme.svelte.ts.
//
// index.html har et lite skript som setter temaet før appen lastes. Nøkkelen, verdiene
// og fargene der må stemme med dette.

/** Det brukeren kan velge. «system» følger operativsystemet. */
export type ThemeChoice = 'system' | 'light' | 'dark'

/** Det som faktisk vises. */
export type Theme = 'light' | 'dark'

/** Rekkefølgen i velgeren, og rekkefølgen knappen på smale skjermer blar i. */
export const THEME_CHOICES: readonly ThemeChoice[] = ['light', 'dark', 'system']

export const THEME_STORAGE_KEY = 'metabolismekart:tema'

export const THEME_LABELS: Record<ThemeChoice, string> = {
  light: 'Lyst',
  dark: 'Mørkt',
  system: 'System',
}

/** Fargen på topplinjen (--c-surface i app.css), brukt for nettleserens egen ramme. */
export const THEME_COLORS: Record<Theme, string> = {
  light: '#fffefb',
  dark: '#241532',
}

/** Tolker en lagret verdi. Alt som ikke er et gyldig eksplisitt valg, betyr «system». */
export function parseChoice(stored: unknown): ThemeChoice {
  return stored === 'light' || stored === 'dark' ? stored : 'system'
}

/** Temaet som skal vises for et valg, gitt hva systemet foretrekker. */
export function resolveTheme(choice: ThemeChoice, systemPrefersDark: boolean): Theme {
  if (choice === 'system') return systemPrefersDark ? 'dark' : 'light'
  return choice
}

/** Neste valg når man blar med én knapp. */
export function nextChoice(choice: ThemeChoice): ThemeChoice {
  const index = THEME_CHOICES.indexOf(choice)
  return THEME_CHOICES[(index + 1) % THEME_CHOICES.length]
}

/** Verdien av data-theme på <html>. Uten attributt følger stilarket systemet. */
export function themeAttribute(choice: ThemeChoice): Theme | null {
  return choice === 'system' ? null : choice
}
