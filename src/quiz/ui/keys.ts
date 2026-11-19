// Tastaturhjelpere for oppgavene i «Øv». Snarveiene gjelder hele siden (svelte:window),
// så de må vike når tasten hører til noe annet: skriving i et felt, eller en knapp eller
// lenke som selv svarer på Enter og mellomrom.

/** Sant når tastetrykket har en hjelpetast som gjør det til noe annet enn en snarvei. */
export function hasModifier(event: KeyboardEvent): boolean {
  return event.ctrlKey || event.metaKey || event.altKey
}

/** Sant når det skrives i et felt: bokstaver og tall skal da havne i feltet. */
export function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true
  if (target instanceof HTMLInputElement) {
    return !['checkbox', 'radio', 'button', 'submit', 'reset'].includes(target.type)
  }
  return false
}

/** Sant når Enter og mellomrom alt betyr noe der fokus står (knapp, lenke, sammendrag). */
export function isActivatable(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.closest('button, a, summary') !== null
}

/**
 * Tallet en talltast står for (1–9), eller null. Brukes til å krysse av stikkord nummer n.
 */
export function digitOf(event: KeyboardEvent): number | null {
  return /^[1-9]$/.test(event.key) ? Number(event.key) : null
}

/** Ruller elementet inn i vinduet når det ikke alt er synlig. Uten animasjon. */
export function bringIntoView(element: Element | null | undefined): void {
  element?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

/**
 * Viser `revealed` (fasiten som nettopp kom frem) uten å miste `card` (oppgaven) av syne.
 * Får hele fasiten plass i vinduet, rulles det bare så mye som trengs. Ellers rulles
 * toppen av oppgaven til toppen av vinduet: spørsmålet står da fortsatt fremme mens man
 * krysser av, og resten av fasiten ruller man selv til.
 */
export function revealBelow(
  card: Element | null | undefined,
  revealed: Element | null | undefined,
): void {
  if (!card || !revealed) return
  // Vinduet det rulles i, er flaten under topplinjen, ikke hele nettleservinduet.
  const bottom = window.innerHeight || document.documentElement.clientHeight
  const top = Math.max(0, scrollerOf(card)?.getBoundingClientRect().top ?? 0)
  const cardBox = card.getBoundingClientRect()
  const box = revealed.getBoundingClientRect()
  if (box.bottom <= bottom) return
  if (box.bottom - cardBox.top <= bottom - top) revealed.scrollIntoView({ block: 'nearest' })
  else card.scrollIntoView({ block: 'start' })
}

/** Nærmeste forelder som ruller loddrett, eller null når det er selve siden. */
function scrollerOf(element: Element): Element | null {
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    const overflow = getComputedStyle(parent).overflowY
    if (overflow === 'auto' || overflow === 'scroll') return parent
  }
  return null
}
