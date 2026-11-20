// Merker øvingen setter ved enzymer på kartet (trinn 3 «Forstå», SPEC.md §2.4): de nummererte
// ringene i runde A, og tegnet studenten har valgt (+, ⊣ eller –) i nøytral farge. Etter
// retting står ✓ eller ✗ ved tegnet, så farge aldri er eneste signal.
//
// Kartet vet ikke hva merket betyr: det tegner det ved trinnummeret til pilen (`reaction`),
// på motsatt side av enzymnavnet, og et klikk på det meldes som et klikk på pilen.

export type PinTone = 'ask' | 'active' | 'right' | 'wrong'

export interface MapPin {
  /** Pilen merket står ved (reaksjons-id). */
  reaction: string
  /** Nummeret i ringen («1»), eller tom tekst uten nummer (runde B). */
  number: string
  /** Tegnet som er valgt («+», «⊣», «–»), eller tom tekst. */
  sign: string
  /** ✓ eller ✗ etter retting, ellers tom tekst. */
  verdict: string
  tone: PinTone
  /** Skjermleseretiketten. */
  label: string
}
