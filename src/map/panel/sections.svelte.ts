// Hvilke sammenleggbare seksjoner i informasjonspanelet som er åpne (design/SPEC.md 3.3).
// Huskes per seksjonstype («structures», «explanation», …) under
// `metabolismekart:sec:<type>`, slik at en student som alltid vil se forklaringen, slipper
// å åpne den for hvert trinn. Uten lagring (privat vindu, tjenergjengivelse, tester) huskes
// valget bare så lenge siden står.

export const SECTION_STORAGE_PREFIX = 'metabolismekart:sec:'

const memory = $state<Record<string, boolean>>({})

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

/** Er seksjonstypen åpen? Lukket når ingenting er lagret. */
export function sectionOpen(type: string): boolean {
  if (type in memory) return memory[type]
  try {
    const stored = storage()?.getItem(SECTION_STORAGE_PREFIX + type)
    return stored === '1'
  } catch {
    return false
  }
}

/** Åpne eller lukk en seksjonstype, og husk valget. */
export function setSectionOpen(type: string, open: boolean): void {
  memory[type] = open
  try {
    storage()?.setItem(SECTION_STORAGE_PREFIX + type, open ? '1' : '0')
  } catch {
    // Lagring er slått av: valget gjelder til siden lastes på nytt.
  }
}

/** Glem alle valg (testene). */
export function resetSections(): void {
  for (const key of Object.keys(memory)) delete memory[key]
}
