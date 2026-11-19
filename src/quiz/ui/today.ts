// «I dag: 8 av 20»: dagsmålet slik det står etter siste besvarelse. Vises i kvitteringen
// etter at en oppgave er lagret, så man ser at forsøket ble talt uten å gå til oversikten.
import { streakOf } from '../progress'
import { quizProgress } from '../progress.svelte'

export function todayLine(now = new Date()): string {
  const streak = streakOf(quizProgress.current, now)
  if (streak.goal <= 0) return `I dag: ${streak.today}.`
  const met = streak.metToday ? ' Dagsmålet er nådd.' : ''
  return `I dag: ${streak.today} av ${streak.goal}.${met}`
}
