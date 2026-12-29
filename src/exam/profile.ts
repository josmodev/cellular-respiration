// Eksamensprofilen: hvor ofte og hvor tungt hvert tema er spurt om i de offisielle settene.
// Alt regnes ut fra content/exam/papers.yaml. Rene funksjoner uten nettleser.
import type { ExamPapers, ExamTopic, ExamTopics } from './schema'

/** Et tema er en gjenganger når det er spurt om i minst så mange sett. */
export const REPEATED_FROM = 3

export interface TopicStat {
  topic: ExamTopic
  /** Antall sett temaet er med i, som hovedtema eller sidetema. */
  papers: number
  /** Vekttallene i spørsmålene der temaet er hovedtema, summert over settene. */
  points: number
  /** Navnet på det siste settet temaet var med i, eller null. */
  last: string | null
  repeated: boolean
}

export interface GroupStat {
  id: string
  name: string
  /** Vekttall per sett i snitt. */
  perPaper: number
  topics: TopicStat[]
}

export interface ExamProfile {
  /** Antall sett. */
  papers: number
  /** Antall spørsmål i alt. */
  questions: number
  topics: ReadonlyMap<string, TopicStat>
  /** Gruppene, tyngst først. Temaene i hver står med det hyppigste først. */
  groups: GroupStat[]
}

export function buildProfile(topics: ExamTopics, papers: ExamPapers): ExamProfile {
  const stats = new Map<string, TopicStat>(
    topics.topics.map((topic) => [
      topic.id,
      { topic, papers: 0, points: 0, last: null, repeated: false },
    ]),
  )
  const byDate = [...papers.papers].sort((a, b) => a.date.localeCompare(b.date))
  for (const paper of byDate) {
    const seen = new Set<string>()
    for (const question of paper.questions) {
      const main = stats.get(question.topics[0])
      if (main) main.points += question.points
      for (const id of question.topics) seen.add(id)
    }
    for (const id of seen) {
      const stat = stats.get(id)
      if (!stat) continue
      stat.papers += 1
      stat.last = paper.name
      stat.repeated = stat.papers >= REPEATED_FROM
    }
  }
  const groups = topics.groups
    .map((group) => {
      const own = [...stats.values()].filter((stat) => stat.topic.group === group.id)
      const points = own.reduce((sum, stat) => sum + stat.points, 0)
      return {
        ...group,
        perPaper: points / byDate.length,
        topics: own.sort((a, b) => b.papers - a.papers || b.points - a.points),
      }
    })
    .sort((a, b) => b.perPaper - a.perPaper)
  return {
    papers: byDate.length,
    questions: byDate.reduce((sum, paper) => sum + paper.questions.length, 0),
    topics: stats,
    groups,
  }
}

/** Det høyeste antallet sett noen av temaene er med i. 0 = aldri spurt om. */
export function papersOf(profile: Pick<ExamProfile, 'topics'>, ids: readonly string[]): number {
  return Math.max(0, ...ids.map((id) => profile.topics.get(id)?.papers ?? 0))
}

/** Vekttallene per område i «Øv», summert over settene (content/questions/areas.yaml). */
export function pointsPerArea(profile: Pick<ExamProfile, 'topics'>): Map<string, number> {
  const out = new Map<string, number>()
  for (const { topic, points } of profile.topics.values()) {
    if (topic.area) out.set(topic.area, (out.get(topic.area) ?? 0) + points)
  }
  return out
}
