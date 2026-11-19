// Koblingen mellom pensumvalget i «Øv» og ukevalget på kartet og i banearket.
//
// De to er med vilje to valg, ikke ett:
//
//   kartet og banearket   `app.week` (src/store/app.svelte.ts): én moduluke, «bare denne»
//                         eller «til og med», speilet i adressen. Det er en måte å se på
//                         kartet, og det nullstilles når siden åpnes uten valget i adressen.
//   Øv                    `settings.uptoWeek` (src/quiz/progress.ts): «til og med moduluke
//                         N», lagret i nettleseren sammen med fremdriften. Det er hvor
//                         langt studenten er kommet, og det styrer hvilke kort som
//                         introduseres hver dag. Det skal ikke endre seg fordi man ser på
//                         en senere uke på kartet.
//
// Det som er felles, er alt annet: hvilke moduluker som finnes og hva som hører til hver
// av dem (src/derive/moduleWeeks.ts), og hva «til og med» betyr (`inPensum` i areas.ts
// bruker ukevisningens egen `weekMatches`). Funksjonene her fører det ene valget over i
// det andre når studenten ber om det: «Vis på kartet» fra Øv, og «Øv til og med moduluke
// N» når kartet viser noe annet enn Øv øver på.
import type { WeekFilter } from '../derive/moduleWeeks'
import { formatRoute, withWeekQuery } from '../store/route'

/** Ukevalget på kartet som svarer til pensumvalget i Øv. Null = alle moduluker. */
export function pensumAsWeekFilter(uptoWeek: number | null): WeekFilter | null {
  return uptoWeek === null ? null : { week: uptoWeek, mode: 'upto' }
}

/** Adressen som åpner kartet med pensumvalget markert: «#/kart?moduluke=14&modus=tom». */
export function mapHrefForPensum(uptoWeek: number): string {
  return withWeekQuery(formatRoute({ view: 'map', reaction: null }), pensumAsWeekFilter(uptoWeek))
}

/** Sant når kartet markerer nøyaktig det Øv øver på. */
export function sameSelection(mapWeek: WeekFilter | null, uptoWeek: number | null): boolean {
  if (mapWeek === null || uptoWeek === null) return mapWeek === null && uptoWeek === null
  return mapWeek.mode === 'upto' && mapWeek.week === uptoWeek
}

/**
 * Pensumvalget Øv kan ta over fra ukevalget på kartet: den seneste moduluken med oppgaver
 * som ikke er senere enn den valgte. Øv har bare «til og med», så «bare moduluke 14» på
 * kartet blir «til og med moduluke 14» her, og knappen sier det. Null når Øv ikke har
 * oppgaver så tidlig (støtteukene 11 og 12).
 */
export function pensumFromMapWeek(
  mapWeek: WeekFilter,
  weeksWithTasks: readonly number[],
): number | null {
  const covered = weeksWithTasks.filter((week) => week <= mapWeek.week)
  return covered.length > 0 ? Math.max(...covered) : null
}
