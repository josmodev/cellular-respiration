// Fargetema: lyst, mørkt eller som systemet. Valget ligger som data-theme på <html>
// (se app.css) og huskes i nettleseren. index.html setter det samme før appen lastes.
import {
  parseChoice,
  resolveTheme,
  THEME_COLORS,
  THEME_STORAGE_KEY,
  themeAttribute,
  type Theme,
  type ThemeChoice,
} from './theme'

const inBrowser = typeof window !== 'undefined'
const DARK_QUERY = '(prefers-color-scheme: dark)'

function readChoice(): ThemeChoice {
  try {
    return parseChoice(window.localStorage.getItem(THEME_STORAGE_KEY))
  } catch {
    // Lagring er slått av. Da følger siden systemet.
    return 'system'
  }
}

function writeChoice(choice: ThemeChoice): void {
  try {
    if (choice === 'system') window.localStorage.removeItem(THEME_STORAGE_KEY)
    else window.localStorage.setItem(THEME_STORAGE_KEY, choice)
  } catch {
    // Lagring er slått av. Valget gjelder da bare til siden lukkes.
  }
}

/** Setter valget på dokumentet, slik at stilarket og nettleserens ramme følger med. */
function applyChoice(choice: ThemeChoice): void {
  const attribute = themeAttribute(choice)
  const root = document.documentElement
  if (attribute) root.setAttribute('data-theme', attribute)
  else root.removeAttribute('data-theme')

  // Med et eksplisitt valg får begge theme-color-merkene samme farge. Ellers har de hver
  // sin, og nettleseren velger etter systemet.
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const own: Theme = meta.dataset.scheme === 'dark' ? 'dark' : 'light'
    meta.content = THEME_COLORS[attribute ?? own]
  }
}

class ThemeStore {
  choice = $state<ThemeChoice>(inBrowser ? readChoice() : 'system')
  systemPrefersDark = $state(inBrowser && window.matchMedia(DARK_QUERY).matches)

  /** Temaet som vises nå. */
  readonly resolved: Theme = $derived(resolveTheme(this.choice, this.systemPrefersDark))

  constructor() {
    if (!inBrowser) return
    applyChoice(this.choice)

    // Systemet kan bytte mens siden er åpen, for eksempel ved solnedgang.
    window.matchMedia(DARK_QUERY).addEventListener('change', (event) => {
      this.systemPrefersDark = event.matches
    })

    // Valget kan endres i en annen fane.
    window.addEventListener('storage', (event) => {
      if (event.key !== THEME_STORAGE_KEY && event.key !== null) return
      this.choice = readChoice()
      applyChoice(this.choice)
    })
  }

  set(choice: ThemeChoice): void {
    this.choice = choice
    applyChoice(choice)
    writeChoice(choice)
  }
}

export const theme = new ThemeStore()
