// Dager som tekst (ÅÅÅÅ-MM-DD, lokal tid). Egen fil, slik at både fremdriften og
// overgangen mellom versjoner kan bruke dem uten å importere hverandre.

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/** Lokal dato som ÅÅÅÅ-MM-DD. Dagen skifter ved midnatt der studenten er. */
export function dayKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function parts(day: string): [number, number, number] {
  const [year, month, date] = day.split('-').map(Number)
  return [year, month, date]
}

/** Dagen `offset` dager før (negativ) eller etter (positiv) `day`. */
export function shiftDay(day: string, offset: number): string {
  const [year, month, date] = parts(day)
  // Midt på dagen, så sommertid aldri flytter datoen.
  return dayKey(new Date(year, month - 1, date + offset, 12))
}

/** Kl. 12.00 lokal tid på `day`. Den faste klokken når en historikk med bare dato spilles av. */
export function noonOf(day: string): Date {
  const [year, month, date] = parts(day)
  return new Date(year, month - 1, date, 12)
}

/** Midnatt (lokal tid) i starten av dagen `offset` dager etter den `now` ligger i. */
export function startOfDay(now: Date, offset = 0): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset)
}
