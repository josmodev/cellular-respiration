// Utskrift av trappen og kjernen for alle temaer, til studenten som skal se over
// kjernelisten (SPEC 8, etappe Ø0). Ren tekst (markdown), laget av `buildStairs`. Brukes
// av tests/stair-print.test.ts (`npm run stair:print`), ikke av appen.
import type { Graph } from '../model/graph'
import { fullName } from '../model/names'
import { inPensum } from './areas'
import type { Catalog } from './catalog'
import {
  type AreaStair,
  type CoreReason,
  KEY_QUESTION_DELAY_DAYS,
  KEY_QUESTION_SCORE,
  MIN_COUNTING_TASKS,
  MIN_KEY_QUESTIONS,
  PASS_SHARE,
  READY_THRESHOLD,
  type Stairs,
  STEP_NAMES,
  type StairStep,
} from './stair'

const REASON_LABELS: Record<CoreReason, string> = {
  'rate-limiting': 'hastighetsbegrensende',
  committed: 'forpliktende trinn (committed step)',
  irreversible: 'ført som irreversibelt i innholdet (`reversible: false`)',
  regulated: 'regulert',
  'exam-link': 'lenket fra spørsmål',
  participant: 'substrat eller produkt i et kjernetrinn',
  hub: 'knutepunkt (hub)',
  'exam-depth': 'må kunnes utenat (content/exam/depth.yaml)',
}

function percent(value: number): string {
  return `${Math.round(value * 100)} %`
}

function cell(text: string): string {
  return text.replace(/\|/g, '\\|')
}

function reactionLabel(graph: Graph, id: string): string {
  const reaction = graph.reactions.get(id)
  if (!reaction) return id
  const enzyme = reaction.enzyme ? graph.enzymes.get(reaction.enzyme) : undefined
  return enzyme ? `${fullName(enzyme.name)}: ${reaction.name.nb}` : reaction.name.nb
}

function metaboliteLabel(graph: Graph, id: string): string {
  const metabolite = graph.metabolites.get(id)
  return metabolite ? fullName(metabolite.name) : id
}

function stepSummary(step: StairStep): string {
  if (step.unavailable === 'not-drawn') return 'strek: ikke tegnet ennå'
  const base =
    step.step === 2
      ? `${step.rounds.C?.length ?? 0} navn (runde C), ${step.counting.length} kjernenavn teller`
      : `${step.tasks.length} oppgaver, ${step.counting.length} teller`
  const dash = step.unavailable === 'too-few' ? ' · strek: for få tellende oppgaver' : ''
  return `${base}${dash}`
}

const EFFECT_LABELS = { activates: 'aktiverer', inhibits: 'hemmer' } as const

/**
 * Regulatorene til en reaksjon, med virkning, slik innholdet fører dem. En regulator som
 * virker gjennom et annet ledd (`mechanism: indirect`, `through`), står som indirekte.
 */
function regulationLabel(graph: Graph, reactionId: string): string {
  const reaction = graph.reactions.get(reactionId)
  if (!reaction) return ''
  const nameOf = (id: string): string => graph.metabolites.get(id)?.name.nb ?? id
  const parts = reaction.regulation.map((entry) => {
    const base = `${nameOf(entry.by)} ${EFFECT_LABELS[entry.effect]}`
    if (entry.mechanism !== 'indirect') return base
    return entry.through ? `${base} indirekte (via ${nameOf(entry.through)})` : `${base} indirekte`
  })
  return [...new Set(parts)].join(', ')
}

/** Den første moduluken (av `byWeek`) der `has` er sann for temaet, eller null. */
function firstWeek(
  byWeek: readonly Stairs[],
  areaId: string,
  has: (stair: AreaStair) => boolean,
): number | null {
  for (const stairs of byWeek) {
    const stair = stairs.areas.find((candidate) => candidate.area.id === areaId)
    if (stair && has(stair) && stairs.uptoWeek !== null) return stairs.uptoWeek
  }
  return null
}

/**
 * Hele utskriften. `byWeek` er trappen for hver moduluke («Pensum hittil»), slik at
 * utskriften kan vise når hvert innslag blir kjerne. `appendix` legges til nederst (f.eks.
 * sjekken av eksamens skrivemåter).
 */
export function formatStairReport(
  graph: Graph,
  catalog: Catalog,
  stairs: Stairs,
  appendix: readonly string[] = [],
  byWeek: readonly Stairs[] = [],
): string {
  const out: string[] = []
  const questionsById = new Map(catalog.questions.map((question) => [question.id, question]))
  const areaName = (id: string): string => catalog.index.byId.get(id)?.name.nb ?? id
  const questionLabel = (id: string, areaId: string): string => {
    const question = questionsById.get(id)
    if (!question) return `\`${id}\``
    const where = question.area === areaId ? '' : `, ${areaName(question.area)}`
    // Grunnen i ord først, id-en sist.
    return `«${question.topic}» (moduluke ${question.moduleWeek}${where}; \`${id}\`)`
  }
  // Hvilket tema som har et stoff i kjernen, for stoffer som teller et annet sted.
  const coreOwnerOfMetabolite = (id: string): string | undefined =>
    stairs.areas.find((candidate) => candidate.core.metaboliteIds.has(id))?.area.name.nb
  /** Kjernetrinn som bare er kjerne fordi innholdet fører dem som énveis. */
  const onlyIrreversible = (stair: AreaStair) =>
    stair.core.reactions.filter(
      (entry) => entry.reasons.length === 1 && entry.reasons[0] === 'irreversible',
    )
  /** Stoffer temaets spørsmål i pensum lenker til, som ikke er kjerne (ikke stasjon på veien). */
  const linkedOffPath = (stair: AreaStair): string[] => {
    const out: string[] = []
    for (const question of catalog.questions) {
      if (question.area !== stair.area.id) continue
      if (!inPensum(question.moduleWeek, stairs.uptoWeek)) continue
      for (const id of question.links.metabolites) {
        if (!stair.core.metaboliteIds.has(id) && !out.includes(id)) out.push(id)
      }
    }
    return out
  }
  const weekCell = (week: number | null): string => (week === null ? '–' : String(week))
  const scope =
    stairs.uptoWeek === null ? 'alt som er lagt inn' : `til og med moduluke ${stairs.uptoWeek}`

  out.push('# Trappen og kjernen per tema')
  out.push('')
  out.push(
    `Laget av \`npm run stair:print\` fra innholdet (\`content/\`). Pensum: ${scope}. Alt er utkast: kjernen regnes ut av innholdet, og du godkjenner listen før den tas i bruk.`,
  )
  out.push('')
  out.push('## Kort fortalt')
  out.push('')
  out.push(
    '- Kjernen er det eksamen spør om i hvert tema. Bare kjernen teller for bestått i trinn 1 (kort) og trinn 2 (kartet).',
  )
  out.push(
    '- Et reaksjonstrinn er kjerne når det er regulert, hastighetsbegrensende, forpliktende, ført som énveis, eller et eksamensspørsmål lenker til det. Stoffene inn og ut av disse trinnene er også kjerne.',
  )
  out.push(
    '- Alt annet i veien står under «Hele veien (valgfritt)». Det kan øves, men teller ikke.',
  )
  out.push(
    '- Regulering, kofaktorer og stoffer som ikke er stasjoner på veien, øves i trinn 3 (Forstå) og trinn 4 (Eksamen), ikke på kartet.',
  )
  out.push('- Les «Dette må du ta stilling til» nedenfor før du godkjenner listen.')
  out.push('')

  const decisions: string[] = []
  for (const stair of stairs.areas) {
    const irreversibleOnly = onlyIrreversible(stair)
    if (irreversibleOnly.length > 0) {
      decisions.push(
        `- **${stair.area.name.nb}:** kjerne bare fordi trinnet er ført som énveis: ${irreversibleOnly.map((entry) => reactionLabel(graph, entry.id)).join('; ')}. Skal de telle, eller strykes?`,
      )
    }
  }
  out.push('## Dette må du ta stilling til')
  out.push('')
  if (decisions.length === 0) out.push('Ingenting.')
  else {
    out.push(
      'Regelen kan også endres for alle temaer på én gang: «ført som énveis» teller da bare sammen med en annen grunn. Si fra om du vil det.',
    )
    out.push('')
    out.push(...decisions)
  }
  out.push('')

  out.push('## Slik regnes det')
  out.push('')
  out.push(
    '- **Kjernen** i et tema er reaksjonstrinnene temaet eier som er hastighetsbegrensende, forpliktende (committed), ført som irreversible i innholdet (`reversible: false`, men ikke transport over en membran), har minst én reguleringsinnføring, eller er lenket fra et spørsmål i pensum (`links.reactions`, eller `links.enzymes` for enzymet). I tillegg hovedsubstratene og hovedproduktene i disse reaksjonstrinnene, stoffene merket som knutepunkt (`hub: true`) i temaets veier, og stoffene et spørsmål i pensum lenker til (`links.metabolites`) når de er hovedstoff i en av temaets veier. Stofflenkene er et tillegg til SPEC 2.6.',
  )
  out.push(
    '- Stoffer som innholdet fører som kofaktor eller sidestoff (`role: co`) i et reaksjonstrinn, er ikke med derfra. Men står et vanlig smådel-stoff som hovedstoff (`role: main`) i et kjernetrinn, er det med som alle andre. Si fra om noen av dem skal strykes.',
  )
  out.push(
    '- «Irreversibelt» betyr her bare at innholdet fører trinnet som énveis (`reversible: false`). Flere steder sier notatene i innholdet at forelesningen ikke sier dette, og at det er tegnet slik. Det er ikke en påstand fra forelesningen.',
  )
  out.push(
    '- Et reaksjonstrinn som står i veier fra flere temaer, eies av temaet som står først i `areas.yaml`. Det står i kjernen der. En kartoppgave (et navn) eies på samme måte av det første temaet som har navnet på en tegnet vei, og teller der når navnet er kjerne i et hvilket som helst tema.',
  )
  out.push(
    '- Spørsmålslenker teller bare når spørsmålet selv er i pensum. Derfor kan et reaksjonstrinn fra moduluke 13 først bli kjerne når et spørsmål fra en senere moduluke er med. Kolonnen «Kjerne fra» viser den første moduluken («Pensum hittil») der innslaget er kjerne.',
  )
  out.push(
    '- **Trinn 1** (Kjenn igjen): navnekortene. Bare kortene om kjernen teller. Kortet om hvor en vei foregår (`compartment-pathway`) gjelder en hel vei, ikke et trinn, og teller derfor ikke.',
  )
  out.push(
    '- **Trinn 2** (Gjenkall på kartet): runde A (finn) og B (navngi langs veien) går hele veien og teller ikke. Runde C teller, men bare navnene i kjernen. Hvert kjerneenzym må i tillegg skrives med fullt navn minst én gang.',
  )
  out.push(
    '- **Trinn 3** (Forstå): «Hva skjer når» i runde A (med ringer, teller ikke) og B (teller), og de andre kortene (regulering, hastighetsbegrensende og irreversible trinn, fosforylering, kofaktorer, vitaminer) i runde C. Alt teller.',
  )
  out.push(
    `- **Trinn 4** (Eksamen): alle spørsmålene i temaet. Nøkkelspørsmålene er gjengangerne, fylt opp til ${MIN_KEY_QUESTIONS} med spørsmål som bygger på eksamen og deretter med høyest vekttall.`,
  )
  out.push(
    `- Bestått i trinn 1–3: trinnverdi minst ${percent(READY_THRESHOLD)}, og minst ${percent(PASS_SHARE)} av de tellende oppgavene sitter (klart på et dagsforsøk minst én dag etter forrige forsøk). Trinn 4: trinnverdi minst ${percent(READY_THRESHOLD)}, og hvert nøkkelspørsmål minst ${percent(KEY_QUESTION_SCORE)} på et forsøk minst ${KEY_QUESTION_DELAY_DAYS} dager etter at du sist så stikkordene. Et første forsøk før du har sett stikkordene, beviser ikke et nøkkelspørsmål. Færre enn ${MIN_COUNTING_TASKS} tellende oppgaver gir strek.`,
  )
  out.push('')

  out.push('## Oversikt')
  out.push('')
  out.push(
    '| Tema | Moduluke | Kjerne (reaksjonstrinn / stoffer) | 1 Kjenn igjen | 2 Gjenkall | 3 Forstå | 4 Eksamen |',
  )
  out.push('|---|---|---|---|---|---|---|')
  for (const stair of stairs.areas) {
    const [s1, s2, s3, s4] = stair.steps
    const short = (step: StairStep): string =>
      step.unavailable === 'not-drawn'
        ? '– (ikke tegnet)'
        : `${step.counting.length} av ${step.tasks.length}${step.unavailable === 'too-few' ? ' (strek)' : ''}`
    out.push(
      `| ${cell(stair.area.name.nb)} | ${stair.area.moduleWeek} | ${stair.core.reactions.length} / ${stair.core.metabolites.length} | ${short(s1)} | ${short(s2)} | ${short(s3)} | ${short(s4)} |`,
    )
  }
  out.push('')
  out.push(
    'Tallene er «tellende av alle» oppgaver temaet eier i trinnet. I trinn 2 er det kartoppgavene (finn og navngi); bare kjernenavnene teller.',
  )
  out.push('')

  if (byWeek.length > 0) {
    out.push('## Kjernen per «Pensum hittil»')
    out.push('')
    out.push(
      'Samme tall med pensum til og med hver moduluke: reaksjonstrinn / stoffer i kjernen, og tellende oppgaver i trinn 1 og 2. «–» betyr at temaet ikke er åpnet ennå.',
    )
    out.push('')
    out.push(
      `| Tema | ${byWeek.map((entry) => `Til og med moduluke ${entry.uptoWeek}`).join(' | ')} |`,
    )
    out.push(`|---|${byWeek.map(() => '---').join('|')}|`)
    for (const stair of stairs.areas) {
      const cells = byWeek.map((entry) => {
        const at = entry.areas.find((candidate) => candidate.area.id === stair.area.id)
        if (!at || !at.open) return '–'
        const [s1, s2] = at.steps
        const step2 = s2.unavailable === 'not-drawn' ? 'ikke tegnet' : `${s2.counting.length}`
        return `${at.core.reactions.length} / ${at.core.metabolites.length}; trinn 1: ${s1.counting.length}, trinn 2: ${step2}`
      })
      out.push(`| ${cell(stair.area.name.nb)} | ${cells.map(cell).join(' | ')} |`)
    }
    out.push('')
  }

  for (const stair of stairs.areas) {
    const { area, core } = stair
    out.push(`## ${area.name.nb} (moduluke ${area.moduleWeek})`)
    out.push('')
    out.push(`Id: \`${area.id}\`. Veier: ${area.pathways.map((id) => `\`${id}\``).join(', ')}.`)
    if (!stair.open) out.push('', 'Ingen oppgaver i pensum ennå.')
    out.push('')

    out.push('### Trinnene')
    out.push('')
    out.push('| Trinn | Innhold |')
    out.push('|---|---|')
    for (const step of stair.steps) {
      let detail = stepSummary(step)
      if (step.step === 2 && step.unavailable !== 'not-drawn') {
        const walk = step.rounds.B ?? []
        const foreign = walk.filter((task) => task.areaId !== area.id).length
        detail += `. Runde A og B går hele veien: ${walk.length} mål${foreign > 0 ? `, ${foreign} av dem eies av et annet tema` : ''}`
      }
      if (step.step === 3) {
        const reg = step.tasks.filter((task) => task.family === 'regitem').length
        detail += ` (${reg} «Hva skjer når» i runde A og B, ${step.tasks.length - reg} kort i runde C)`
      }
      out.push(`| ${step.step} ${STEP_NAMES[step.step]} | ${cell(detail)} |`)
    }
    out.push('')

    const keys = stair.steps[3].keyQuestions
    // Nøkkelspørsmålene kan skifte med «Pensum hittil». Hver ny variant vises én gang.
    const earlierSets = new Map<string, number[]>()
    for (const entry of byWeek) {
      const at = entry.areas.find((candidate) => candidate.area.id === area.id)
      const earlier = at?.steps[3].keyQuestions ?? []
      if (!at?.open || entry.uptoWeek === null || earlier.length === 0) continue
      if (earlier.join() === keys.join()) continue
      const weeks = earlierSets.get(earlier.join()) ?? []
      weeks.push(entry.uptoWeek)
      earlierSets.set(earlier.join(), weeks)
    }
    for (const [set, weeks] of earlierSets) {
      const names = set
        .split(',')
        .map((key) => `\`${key.replace(/^q:/, '')}\``)
        .join(', ')
      out.push(`Nøkkelspørsmål med pensum til og med moduluke ${weeks.join(' og ')}: ${names}.`, '')
    }
    if (keys.length > 0) {
      out.push(
        stairs.uptoWeek === null
          ? '**Nøkkelspørsmål med alt pensum (trinn 4):**'
          : `**Nøkkelspørsmål med pensum til og med moduluke ${stairs.uptoWeek} (trinn 4):**`,
      )
      out.push('')
      for (const key of keys) {
        const question = questionsById.get(key.replace(/^q:/, ''))
        if (!question) continue
        const why = question.askedRepeatedly
          ? 'gjenganger'
          : question.origin === 'exam-paraphrased'
            ? 'bygger på eksamen'
            : 'høyest vekttall'
        out.push(
          `- \`${question.id}\`: ${question.topic} (${question.points} vekttall, moduluke ${question.moduleWeek}; ${why})`,
        )
      }
      out.push('')
    }

    out.push(`### Kjernen: reaksjonstrinn (${core.reactions.length})`)
    out.push('')
    if (core.reactions.length === 0) out.push('Ingen.')
    else {
      out.push('| Reaksjonstrinn | Hvorfor | Moduluke | Kjerne fra |')
      out.push('|---|---|---|---|')
      for (const entry of core.reactions) {
        const reasons = entry.reasons.map((reason) => {
          if (reason === 'exam-link') {
            return `${REASON_LABELS[reason]} ${entry.questions.map((id) => questionLabel(id, area.id)).join(', ')}`
          }
          if (reason === 'regulated') {
            const by = regulationLabel(graph, entry.id)
            return by ? `${REASON_LABELS[reason]} (${by})` : REASON_LABELS[reason]
          }
          return REASON_LABELS[reason]
        })
        const from = firstWeek(byWeek, area.id, (at) => at.core.reactionIds.has(entry.id))
        out.push(
          `| ${cell(reactionLabel(graph, entry.id))} | ${cell(reasons.join('; '))} | ${entry.week} | ${weekCell(from)} |`,
        )
      }
    }
    out.push('')

    // Kjernetrinn på temaets veier som et annet tema eier (og har i sin kjerne).
    const foreign: string[] = []
    for (const id of new Set(
      area.pathways
        .flatMap((pathwayId) => graph.pathways.get(pathwayId)?.steps ?? [])
        .map((step) => step.reaction),
    )) {
      const owner = catalog.index.ofReaction.get(id)
      if (!owner || owner.id === area.id) continue
      const ownerStair = stairs.areas.find((candidate) => candidate.area.id === owner.id)
      if (ownerStair?.core.reactionIds.has(id)) {
        foreign.push(`${reactionLabel(graph, id)} (${owner.name.nb})`)
      }
    }
    if (foreign.length > 0) {
      out.push(
        `Kjernetrinn på veien som eies av et annet tema, og teller der (${foreign.length}): ${foreign.join('; ')}.`,
      )
      out.push('')
    }

    // Kjernetrinn uten et tellende navnekort i trinn 1 (ingen enzym, eller enzymet har kortet
    // sitt et annet sted).
    const step1 = stair.steps[0]
    const withoutCard = core.reactions.filter(
      (entry) => !step1.counting.some((task) => task.reactionId === entry.id),
    )
    if (withoutCard.length > 0) {
      out.push(
        `Kjernetrinn uten eget tellende navnekort i trinn 1 (${withoutCard.length}): ${withoutCard.map((entry) => reactionLabel(graph, entry.id)).join('; ')}. Tallet for kjernen er derfor høyere enn det som kan øves i trinn 1.`,
      )
      out.push('')
    }

    const irreversibleOnly = onlyIrreversible(stair)
    if (irreversibleOnly.length > 0) {
      out.push(
        `Kjerne bare fordi trinnet er ført som énveis (${irreversibleOnly.length}): ${irreversibleOnly.map((entry) => reactionLabel(graph, entry.id)).join('; ')}. Ingen regulering, flagg eller spørsmål gjør dem til kjerne. Stryk dem hvis eksamen ikke spør om dem.`,
      )
      out.push('')
    }

    // Kjerneenzymer i et tegnet tema som ikke har noen kartoppgave (veien er ikke tegnet).
    if (stair.drawn) {
      const enzymesWithoutTask = core.enzymes.filter(
        (id) => !stairs.tasks.has(`map:name:enzyme:${id}`),
      )
      if (enzymesWithoutTask.length > 0) {
        out.push(
          `Kjerneenzymer uten kartoppgave i pensum (${enzymesWithoutTask.length}): ${enzymesWithoutTask
            .map((id) => {
              const enzyme = graph.enzymes.get(id)
              return enzyme ? fullName(enzyme.name) : id
            })
            .join('; ')}. De øves i trinn 1, men ikke på kartet.`,
        )
        out.push('')
      }
    }

    out.push(`### Kjernen: stoffer (${core.metabolites.length})`)
    out.push('')
    if (core.metabolites.length === 0) out.push('Ingen.')
    else {
      out.push('| Stoff | Hvorfor | Moduluke | Kjerne fra |')
      out.push('|---|---|---|---|')
      for (const entry of core.metabolites) {
        const reasons: string[] = []
        if (entry.reasons.includes('hub')) reasons.push(REASON_LABELS.hub)
        if (entry.questions.length > 0) {
          reasons.push(
            `${REASON_LABELS['exam-link']} ${entry.questions.map((id) => questionLabel(id, area.id)).join(', ')}`,
          )
        }
        if (entry.via.length > 0) {
          const names = entry.via.map((id) => {
            const reaction = graph.reactions.get(id)
            const enzyme = reaction?.enzyme ? graph.enzymes.get(reaction.enzyme) : undefined
            return enzyme ? enzyme.name.nb : (reaction?.name.nb ?? id)
          })
          reasons.push(`substrat eller produkt: ${[...new Set(names)].join(', ')}`)
        }
        const mapTask = stairs.tasks.get(`map:name:metabolite:${entry.id}`)
        if (mapTask && mapTask.areaId !== area.id) {
          reasons.push(`kartoppgaven hører til ${areaName(mapTask.areaId)} og teller der`)
        }
        const from = firstWeek(byWeek, area.id, (at) => at.core.metaboliteIds.has(entry.id))
        out.push(
          `| ${cell(metaboliteLabel(graph, entry.id))} | ${cell(reasons.join('; '))} | ${entry.week} | ${weekCell(from)} |`,
        )
      }
    }
    out.push('')

    // Kjernestoffer i et tegnet tema som ikke har noen kartoppgave (ikke plassert som stasjon).
    if (stair.drawn) {
      const unplaced = core.metabolites.filter(
        (entry) => !stairs.tasks.has(`map:name:metabolite:${entry.id}`),
      )
      if (unplaced.length > 0) {
        out.push(
          `Kjernestoffer uten kartoppgave i pensum (ikke plassert som stasjon på en tegnet vei, eller veien er ikke tegnet) (${unplaced.length}): ${unplaced.map((entry) => metaboliteLabel(graph, entry.id)).join('; ')}.`,
        )
        out.push('')
      }
    }

    const offPath = linkedOffPath(stair)
    if (offPath.length > 0) {
      out.push(
        `Stoffer spørsmålene lenker til som ikke er stasjon på veien (øves i trinn 3 og 4, ikke i trinn 2) (${offPath.length}): ${offPath.map((id) => metaboliteLabel(graph, id)).join('; ')}.`,
      )
      out.push('')
    }

    const restReactions = stair.reactionIds.filter((id) => !core.reactionIds.has(id))
    const restMetabolites = stair.metaboliteIds.filter((id) => !core.metaboliteIds.has(id))
    const restMetaboliteLabel = (id: string): string => {
      const owner = coreOwnerOfMetabolite(id)
      return owner
        ? `${metaboliteLabel(graph, id)} (kjerne i ${owner}, teller der)`
        : metaboliteLabel(graph, id)
    }
    out.push('### Hele veien (valgfritt)')
    out.push('')
    out.push(
      'Kan øves, og runde B i trinn 2 går alltid hele veien, men teller ikke for bestått her og tar ikke plass i dagens repetisjon. Et stoff som er kjerne i et annet tema, teller der (det står i parentes).',
    )
    out.push('')
    out.push(
      `- Reaksjonstrinn (${restReactions.length}): ${restReactions.length === 0 ? 'ingen' : restReactions.map((id) => reactionLabel(graph, id)).join('; ')}`,
    )
    out.push(
      `- Stoffer (${restMetabolites.length}): ${restMetabolites.length === 0 ? 'ingen' : restMetabolites.map(restMetaboliteLabel).join('; ')}`,
    )
    out.push('')
  }

  out.push(`## På tvers: knutepunkter (${stairs.across.length})`)
  out.push('')
  out.push(
    'Utenfor trappen. Én oppgave per stoff med `hub: true` som har nok innganger og utganger i pensum.',
  )
  out.push('')
  for (const task of stairs.across) {
    out.push(
      `- ${task.debugLabel} (\`${task.key}\`, moduluke ${task.week}; temaer: ${task.areaIds.map(areaName).join(', ')})`,
    )
  }
  out.push('')

  if (appendix.length > 0) {
    out.push(...appendix)
    out.push('')
  }
  return out.join('\n')
}
