// «Følg et molekyl»: skjemaet for en reise (content/journeys/<id>.yaml), og lasteren som
// leser og kontrollerer filene mot innholdet.
//
// En reise er en ordnet liste etapper med trinn. Et trinn peker enten på en reaksjon i
// innholdet (da kommer navn, enzym, ligning og støkiometri derfra), eller det er et sted,
// en transport uten reaksjon, et veivalg, en hel vei eller regnskapet til slutt. Ingen
// tall for ATP, NADH, FADH₂ eller CO₂ står i filen: de regnes ut i src/derive/journey.ts
// fra deltakerne i reaksjonene. Kursens to omregningstall (ATP per NADH og per FADH₂) står i
// content/facts.yaml, og reisen peker på dem.
//
// Mappen content/journeys er utenfor grafen (SEPARATE_GROUPS i src/model/load.ts), slik
// som spørsmålene til «Øv». Den leses her.
//
// Feltene for kamera og kart (mark, frame, framePhone, zoom, signAt, preview, token)
// brukes først av reisens grensesnitt. De står her så filen kan skrives ferdig nå.
import { parseDocument } from 'yaml'
import { z } from 'zod'
import no from 'zod/v4/locales/no.js'
import type { Graph } from './graph'
import { formatPath } from './problem'
import { Id, NodeKey, Pt, Review } from './schema'

const Nb = z.string().min(1)

/** En boks i verdenskoordinater: [[x1, y1], [x2, y2]]. */
const Frame = z.tuple([Pt, Pt])

/**
 * Valgene som avgjør om en etappe er med: { valg-id: alternativ-id }. Etappen er med når
 * alle valgene står slik.
 */
const When = z.record(Id, Id)

/** Kamera og tekst som alle trinn kan ha. */
const StepCommon = {
  /** Kort spørsmål til studenten i tillegg til de faste («Hva skjer nå?»). */
  ask: Nb.optional(),
  /** Hva markøren viser når det ikke er karbonskjelettet (e⁻, H⁺, ATP). */
  token: z.string().min(1).optional(),
  /** Kameraet: verdensboksen som vises. Uten feltet: endene av trinnet. */
  frame: Frame.optional(),
  framePhone: Frame.optional(),
  /** `atom` lar kameraet gå helt inn (membranproteinene). */
  zoom: z.enum(['atom']).optional(),
  /**
   * Om trinnets egne tekster (text, points, note, aside, ask, alternativene) står i
   * forelesningene. `false`: kortet merker dem «Ikke fra forelesning». Uten feltet er det
   * ikke avgjort, og kortet sier bare at teksten er reisens utkast.
   */
  lecture: z.boolean().optional(),
  /**
   * Om `aside` står i forelesningene, når det er annerledes enn `lecture`: den ene setningen
   * er reisens egen, mens resten av trinnet er forelest. Da merkes bare den.
   */
  asideLecture: z.boolean().optional(),
}

/** Et trinn som er en reaksjon i innholdet. */
export const JourneyReactionStep = z.strictObject({
  reaction: Id,
  /** Egen id når samme reaksjon står to ganger i reisen. Ellers er reaksjons-id-en trinnets id. */
  id: Id.optional(),
  /** Veien trinnet tegnes i, når det ikke er etappens vei (kompleks II). */
  pathway: Id.optional(),
  /** Hvilke «må kunne»-punkter som står først (indekser). Standard: de tre første. */
  know: z.array(z.number().int().nonnegative()).optional(),
  /** Én setning fra reisen selv, vist merket «reisens tekst». */
  aside: Nb.optional(),
  /**
   * `false`: trinnet fortelles per elektronpar og føres ikke i regnskapet (kjeden). Det
   * er omregningen i `settle` som gjør bærerne om til ATP.
   */
  account: z.boolean().default(true),
  /** Bærerne trinnet går én gang for («går for n elektronpar»). */
  per: z.array(NodeKey).optional(),
  /** Navnet på bæreren i fortellingen («NADH», «FADH₂»). */
  carrier: z.string().min(1).optional(),
  /** Bærere som gjøres om til ATP her: `rate` er en nøkkel i reisens `rates`. */
  settle: z.array(z.strictObject({ carrier: NodeKey, rate: Id })).optional(),
  /**
   * Markøren kommer langs en etappe (links i layout/world.yaml) før reaksjonen: glukose fra
   * blodet ut til cellen, før opptaket gjennom GLUT.
   */
  fromLink: Id.optional(),
  /** Markøren går videre langs en etappe (links i layout/world.yaml) etter reaksjonen. */
  thenLink: Id.optional(),
  /**
   * Produktet markøren følger, når det ikke er der kanten ender: grenen til fettsyren i
   * monoacylglyserollipasen, der hovedsporet ender i glyserol. En metabolitt-id.
   */
  follow: Id.optional(),
  ...StepCommon,
})

/** Et sted på kartet uten reaksjon: starten. */
const PlaceStep = z.strictObject({
  id: Id,
  kind: z.literal('place'),
  /** Stasjonen («metabolitt» eller «metabolitt@kompartment»). */
  at: NodeKey,
  title: Nb,
  text: Nb.optional(),
  points: z.array(Nb).default([]),
  /** Én setning fra reisen selv etter teksten, med sitt eget merke (`asideLecture`). */
  aside: Nb.optional(),
  ...StepCommon,
})

/**
 * En transport uten egen reaksjon i innholdet: elektronene fra sitronsyresyklusen til
 * kjeden (`carriers`). Trinnet fører ingenting i regnskapet.
 */
const TransportStep = z
  .strictObject({
    id: Id,
    kind: z.literal('transport'),
    title: Nb,
    enzyme: Nb.optional(),
    text: Nb.optional(),
    points: z.array(Nb).default([]),
    note: Nb.optional(),
    /** Etappen på kartet markøren følger (links i layout/world.yaml). */
    link: Id.optional(),
    /**
     * Ledestreken markøren følger i stedet for en etappe: den veien `pathway` har tegnet til
     * stasjonen `to` (leads i layouten), som NADH fra β-oksidasjonen til kompleks I.
     */
    lead: z.strictObject({ pathway: Id, to: NodeKey }).optional(),
    ...StepCommon,
  })
  .refine((step) => !(step.link !== undefined && step.lead !== undefined), {
    message: '«link» og «lead» kan ikke stå sammen',
    path: ['lead'],
  })

export const JourneyOption = z.strictObject({
  id: Id,
  label: Nb,
  sub: Nb.optional(),
  hint: Nb.optional(),
  /** Veien alternativet kjører (skyttelen), for et `pathway`-trinn som peker på valget. */
  pathway: Id.optional(),
  /** Reaksjonen som forhåndsvises som et stiplet bånd på kartet. */
  preview: Id.optional(),
  /** Der A/B-skiltet står. */
  signAt: Pt.optional(),
  /**
   * Skiltet henger under punktet i stedet for over (der veinavnet står over sporet og
   * skiltet ellers ville dekket det).
   */
  signBelow: z.boolean().optional(),
})

/** Et veivalg. Før studenten har valgt, gjelder `preset` (eller det første alternativet). */
const ChoiceStep = z.strictObject({
  id: Id,
  kind: z.literal('choice'),
  at: NodeKey,
  title: Nb,
  text: Nb.optional(),
  /** Alternativet som står valgt til studenten velger selv (kursets eget). */
  preset: Id.optional(),
  options: z.array(JourneyOption).min(2),
  ...StepCommon,
})

/**
 * Et trinn i en vei vist steg for steg (`inner` på et `pathway`-trinn): det som er annerledes
 * enn for veien som ett trinn. Nøkkelen er reaksjons-id-en i veien.
 */
export const JourneyInnerStep = z.strictObject({
  /**
   * Hva markøren viser her. Uten feltet: veitrinnets `token`. `false`: karbontallet til
   * stoffet markøren står ved (`carbons` i innholdet), der det som følges ikke er elektronene
   * lenger (aspartat tilbake til cytosol).
   */
  token: z.union([z.string().min(1), z.literal(false)]).optional(),
  /**
   * Stasjonen markøren går videre til langs veiens ledestrek (leads i layouten), der det
   * trinnet leverer, går videre: NADH i matriks, QH₂ til koenzym Q.
   */
  endAt: NodeKey.optional(),
  /** Hvilke «må kunne»-punkter som står først (indekser), som på et reaksjonstrinn. */
  know: z.array(z.number().int().nonnegative()).optional(),
  frame: Frame.optional(),
  framePhone: Frame.optional(),
  /** Reisens egen setning for trinnet, som `aside` på et reaksjonstrinn. */
  aside: Nb.optional(),
  /** Kort spørsmål til studenten, som `ask` på et reaksjonstrinn. */
  ask: Nb.optional(),
  /** Om trinnets egne tekster (aside, ask) står i forelesningene, som `lecture` ellers. */
  lecture: z.boolean().optional(),
})

/**
 * En hel vei som ett trinn, i én av to former:
 *
 *   - veien alternativet i valget `from` peker på (skyttelen). Med bryteren `expand` slått
 *     på står veiens egne trinn i stedet.
 *   - en fast vei (`pathway` og `unfold: true`): veiens egne trinn står alltid steg for
 *     steg (β-oksidasjonen, der rundene er `times` i veien).
 *
 * Veien kjøres én gang per `per`-bærer.
 */
const PathwayStep = z
  .strictObject({
    id: Id,
    kind: z.literal('pathway'),
    from: Id.optional(),
    /** Den faste veien trinnet kjører (krever `unfold: true`, utelukker `from`). */
    pathway: Id.optional(),
    /** Veiens trinn står alltid steg for steg. Bare sammen med `pathway`. */
    unfold: z.boolean().default(false),
    per: NodeKey,
    expand: Id.optional(),
    /** Det som er annerledes for enkelte av veiens trinn når de vises steg for steg. */
    inner: z.record(Id, JourneyInnerStep).optional(),
    ...StepCommon,
  })
  .superRefine((step, ctx) => {
    const issue = (path: string, message: string) =>
      ctx.addIssue({ code: 'custom', path: [path], message })
    if (step.pathway === undefined) {
      if (step.from === undefined) issue('from', 'trinnet trenger enten «from» eller «pathway»')
      if (step.unfold) issue('unfold', '«unfold» gjelder bare sammen med «pathway»')
      return
    }
    if (step.from !== undefined) issue('from', '«from» og «pathway» kan ikke stå sammen')
    if (step.expand !== undefined) issue('expand', 'en fast vei («pathway») har ingen bryter')
    if (!step.unfold) issue('unfold', 'en fast vei («pathway») trenger «unfold: true»')
  })

/** Regnskapet til slutt. */
const SummaryStep = z.strictObject({
  id: Id,
  kind: z.literal('summary'),
  at: NodeKey,
  title: Nb,
  /**
   * Fast linje under det store tallet, i stedet for navnet på det siste veivalget: der
   * valget ikke endrer tallet, og tallet trenger en forklaring (alanin: bare nitrogenet).
   */
  note: Nb.optional(),
  /** Hovedpoengene i oppsummeringen, for en reise uten regnskap (`ledger: []`). */
  points: z.array(Nb).default([]),
  ...StepCommon,
})

export const JourneyStep = z.union([
  JourneyReactionStep,
  PlaceStep,
  TransportStep,
  ChoiceStep,
  PathwayStep,
  SummaryStep,
])

export const JourneyStage = z.strictObject({
  id: Id,
  title: Nb,
  short: Nb,
  /** Ordet i tabellen til slutt («2 NADH fra glykolysen»). */
  source: Nb.optional(),
  /** Veien trinnene tegnes i. */
  pathway: Id.optional(),
  when: When.optional(),
  /** Der etappens nummer står på kartet mens reisen pågår. */
  mark: Pt.optional(),
  /**
   * `false`: etappen kobles ikke til øvingen (temaet veien hører til), selv om den har en
   * vei. Lipolysen i fettreisen, der temaet er hele lipidstoffskiftet.
   */
  practice: z.boolean().default(true),
  /**
   * `false`: etappen tilbyr ikke linjen inn til øvingen (heller ikke midt i etappen på
   * telefon), men temaet kan fortsatt åpne reisen her («Se veien først»). Første etappe i
   * aminosyrereisen, der linjen ellers ville kommet etter ett trinn.
   */
  practiceLine: z.boolean().default(true),
  steps: z.array(JourneyStep).min(1),
})

/** En rad i regnskapet: hva som telles, og hvilke metabolitter som telles i den. */
export const LedgerRow = z.strictObject({
  key: Id,
  label: Nb,
  head: Nb.optional(),
  from: z.array(Id).min(1),
  /** Fakta (content/facts.yaml) som begrunner at flere stoffer telles sammen (GTP som ATP). */
  basis: z.array(Id).default([]),
  /**
   * Stoffer som trekkes fra raden: hver enhet som dannes, teller −1 (AMP fra aktiveringen av
   * en fettsyre i ATP-raden). `basis` er faktumet som begrunner tellemåten.
   */
  minus: z.array(z.strictObject({ metabolite: Id, basis: Id })).default([]),
})

/** En kontroll som regnes ut på nytt fra reisen. Også enhetstestene bruker dem. */
export const JourneyCheck = z.strictObject({
  id: Id,
  label: Nb,
  expect: z.number(),
  /** Regnskapsraden som summeres over `stages` (standard ATP-raden). */
  row: Id.optional(),
  stages: z.array(Id).optional(),
  /** Verdien i ATP (åpne bærere regnet om) i stedet for raden alene. */
  worth: z.boolean().default(false),
  /** Del på antall runder (sitronsyresyklusen går to ganger per glukose). */
  perRound: z.boolean().default(false),
  /** Hele reisen med disse valgene: ATP til slutt. */
  total: When.optional(),
  /**
   * Om tallet står i forelesningene. `false`: kortene merker tallet «ikke fra forelesning»
   * der det vises (kontrollen, og summen for alternativet i veivalget og sluttkortet).
   * Uten feltet er det ikke avgjort, og ingen merknad vises.
   */
  lecture: z.boolean().optional(),
})

export const Journey = z.strictObject({
  id: Id,
  /**
   * Plassen i listen «Følg» (lavest først). Reiser uten feltet kommer etter, og like plasser
   * sorteres på filnavnet.
   */
  order: z.number().int().optional(),
  title: Nb,
  /** Kort tittel til reiseloggen på telefon, der `title` ellers kuttes. */
  short: Nb.optional(),
  subtitle: Nb.optional(),
  /**
   * Startflagget på kartet. `align: start`: flagget står til høyre fra stasjonen i stedet for
   * midt over den (en stasjon helt i vest, der et midtstilt flagg havner utenfor skjermen).
   * `align: right`: som `start`, men flagget begynner et stykke til høyre for stasjonen, så
   * det som står like til venstre for den, er fritt (veinavnet «pyruvatoksidasjon» under
   * pyruvat i den utzoomede cellen, over alanin). `align: left`: flagget slutter ved
   * stasjonen. På en smal skjerm, der det ville havnet utenfor, står det som `start`.
   */
  flag: z
    .strictObject({
      text: Nb,
      at: NodeKey,
      align: z.enum(['center', 'start', 'right', 'left']).optional(),
    })
    .optional(),
  start: z.strictObject({
    metabolite: Id,
    count: z.number().positive(),
    /**
     * Stoffet regnskapet er «per», når det ikke er `metabolite` («per palmitat» der
     * reaksjonene bruker den generiske fettsyren). En metabolitt-id.
     */
    as: Id.optional(),
  }),
  /**
   * Radene i regnskapet. Tom liste: reisen har ikke noe regnskap (fra gen til protein, der
   * trinnene er prosesstrinn uten balansert ligning). Da går hvert trinn én gang, loggen viser
   * ingen celler, og sluttkortet oppsummerer etappene i stedet for ATP.
   */
  ledger: z.array(LedgerRow),
  /** Nøkkel → id i content/facts.yaml med et tall (ATP per bærer). */
  rates: z.record(Id, Id).default({}),
  /**
   * Det kjedetrinnene flytter over membranen, og hvor det ender: «Per NADH: 4 + 4 + 2 =
   * 10 H⁺» telles fra deltakerne med denne metabolitten i dette kompartmentet på
   * produktsiden.
   */
  /**
   * H⁺ per bærer i kjeden, telt fra deltakerne. `lecture: false`: summen («4 + 4 + 2 = 10»)
   * står ikke i forelesningene og merkes slik på kortet (leddene er reaksjonenes egne).
   */
  pumped: z.strictObject({ metabolite: Id, to: Id, lecture: z.boolean().optional() }).optional(),
  checks: z.array(JourneyCheck).default([]),
  stages: z.array(JourneyStage).min(1),
  review: Review.default({ status: 'draft', sources: [] }),
})

export type JourneyOption = z.infer<typeof JourneyOption>
export type JourneyInnerStep = z.infer<typeof JourneyInnerStep>
export type JourneyStep = z.infer<typeof JourneyStep>
export type JourneyReactionStep = z.infer<typeof JourneyReactionStep>
export type JourneyStage = z.infer<typeof JourneyStage>
export type LedgerRow = z.infer<typeof LedgerRow>
export type JourneyCheck = z.infer<typeof JourneyCheck>
export type Journey = z.infer<typeof Journey>
export type ChoiceStep = Extract<JourneyStep, { kind: 'choice' }>
export type PathwayStep = Extract<JourneyStep, { kind: 'pathway' }>

/** Om reisen fører regnskap (ATP, NADH …). Reisen fra gen til protein gjør det ikke. */
export function hasLedger(journey: Journey): boolean {
  return journey.ledger.length > 0
}

/** Trinnets id: reaksjons-id-en, eller trinnets egen id. */
export function stepId(step: JourneyStep): string {
  return 'reaction' in step ? (step.id ?? step.reaction) : step.id
}

/**
 * Bryterne reisen har (`expand` på et `pathway`-trinn): slått på står veiens egne trinn i
 * stedet for veien som ett trinn. I rekkefølgen de står i reisen.
 */
export function switchesOf(journey: Journey): string[] {
  const out: string[] = []
  for (const stage of journey.stages) {
    for (const step of stage.steps) {
      if ('kind' in step && step.kind === 'pathway' && step.expand && !out.includes(step.expand)) {
        out.push(step.expand)
      }
    }
  }
  return out
}

/** Alle veivalgene i reisen, i rekkefølge. */
export function choicesOf(journey: Journey): ChoiceStep[] {
  return journey.stages.flatMap((stage) =>
    stage.steps.filter((step): step is ChoiceStep => 'kind' in step && step.kind === 'choice'),
  )
}

/* ---------- lasting og kontroll ---------- */

export interface JourneyProblem {
  file: string
  /** Feltsti i filen, f.eks. `stages[2].steps[0].reaction`. */
  path?: string
  message: string
}

export interface JourneyLoad {
  journeys: Journey[]
  problems: JourneyProblem[]
}

const localeError = no().localeError
const YAML_EXT = /\.ya?ml$/

/**
 * Leser reisefilene. Med `graph` kontrolleres også at alt reisen peker på, finnes i
 * innholdet (se checkJourney). Reisene kommer i rekkefølgen `order` gir, så filnavnet.
 */
export function parseJourneys(files: Record<string, string>, graph?: Graph): JourneyLoad {
  const out: JourneyLoad = { journeys: [], problems: [] }
  for (const rawPath of Object.keys(files).sort()) {
    const file = rawPath.replace(/^(\.\/|\/)+/, '')
    const doc = parseDocument(files[rawPath])
    if (doc.errors.length > 0) {
      for (const error of doc.errors) {
        out.problems.push({ file, message: `YAML-feil: ${error.message.split('\n')[0]}` })
      }
      continue
    }
    const parsed = Journey.safeParse(doc.toJS(), { error: localeError })
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        out.problems.push({ file, path: formatPath(issue.path), message: issue.message })
      }
      continue
    }
    const base = (file.split('/').pop() ?? '').replace(YAML_EXT, '')
    if (base !== parsed.data.id) {
      out.problems.push({
        file,
        path: 'id',
        message: `filen heter «${base}», men reisen har id «${parsed.data.id}». Filen skal hete content/journeys/${parsed.data.id}.yaml`,
      })
    }
    out.journeys.push(parsed.data)
    if (graph) {
      for (const problem of checkJourney(parsed.data, graph))
        out.problems.push({ file, ...problem })
    }
  }
  // Filene er lest i filnavnrekkefølge, og sort er stabil: like plasser beholder den.
  const rank = (journey: Journey) => journey.order ?? Number.MAX_SAFE_INTEGER
  out.journeys.sort((a, b) => rank(a) - rank(b))
  return out
}

/** Tallet i et faktum slik det står («2,5» eller «ca. 1,5»), eller null. */
export function factNumber(value: string | undefined): number | null {
  const match = value?.match(/-?\d+(?:[.,]\d+)?/)
  return match ? Number(match[0].replace(',', '.')) : null
}

/**
 * Regler på tvers av reisen og innholdet: alle reaksjoner, veier, stasjoner, fakta og
 * valg reisen nevner, finnes. Stasjonene kontrolleres på metabolitten (stasjonene selv
 * hører til kartet). Etappene (`link`, `thenLink`) skal stå under links i layout/world.yaml.
 */
export function checkJourney(journey: Journey, graph: Graph): { path: string; message: string }[] {
  const problems: { path: string; message: string }[] = []
  const add = (path: string, message: string) => problems.push({ path, message })
  const metabolite = (path: string, key: string) => {
    const id = key.split('@')[0]
    if (!graph.metabolites.has(id)) add(path, `finner ingen metabolitt «${id}»`)
  }
  const pathway = (path: string, id: string | undefined) => {
    if (id !== undefined && !graph.pathways.has(id)) add(path, `finner ingen vei «${id}»`)
  }
  const reaction = (path: string, id: string | undefined) => {
    if (id !== undefined && !graph.reactions.has(id)) add(path, `finner ingen reaksjon «${id}»`)
  }

  // Uten rader er det ingenting å kontrollere eller gjøre om.
  if (!hasLedger(journey)) {
    if (journey.checks.length > 0) add('checks', 'en reise uten regnskap har ingen kontroller')
    if (Object.keys(journey.rates).length > 0) add('rates', 'en reise uten regnskap har ingen tall')
  }
  metabolite('start.metabolite', journey.start.metabolite)
  if (journey.start.as !== undefined) metabolite('start.as', journey.start.as)
  if (journey.pumped) {
    metabolite('pumped.metabolite', journey.pumped.metabolite)
    if (!graph.compartments.has(journey.pumped.to)) {
      add('pumped.to', `finner ikke kompartmentet «${journey.pumped.to}»`)
    }
  }
  if (journey.flag) metabolite('flag.at', journey.flag.at)
  journey.ledger.forEach((row, r) => {
    row.from.forEach((id, i) => metabolite(`ledger[${r}].from[${i}]`, id))
    row.basis.forEach((id, i) => {
      if (!graph.facts.has(id)) add(`ledger[${r}].basis[${i}]`, `finner ingen fakta «${id}»`)
    })
    row.minus.forEach((entry, i) => {
      metabolite(`ledger[${r}].minus[${i}].metabolite`, entry.metabolite)
      if (!graph.facts.has(entry.basis)) {
        add(`ledger[${r}].minus[${i}].basis`, `finner ingen fakta «${entry.basis}»`)
      }
    })
  })
  // Et stoff hører til én rad, én gang: står det både under `from` og `minus`, eller under
  // `minus` to ganger, ville leddet blitt ført feil (tillegg i stedet for trekk, eller i to
  // rader).
  const counted = new Map<string, number>()
  for (const row of journey.ledger) {
    for (const id of [...row.from, ...row.minus.map((entry) => entry.metabolite)]) {
      counted.set(id, (counted.get(id) ?? 0) + 1)
    }
  }
  journey.ledger.forEach((row, r) => {
    row.minus.forEach((entry, i) => {
      if ((counted.get(entry.metabolite) ?? 0) > 1) {
        add(
          `ledger[${r}].minus[${i}].metabolite`,
          `«${entry.metabolite}» står flere steder i regnskapet. Et stoff som trekkes fra, kan bare stå én gang`,
        )
      }
    })
  })
  for (const [key, factId] of Object.entries(journey.rates)) {
    const fact = graph.facts.get(factId)
    if (!fact) add(`rates.${key}`, `finner ingen fakta «${factId}» i content/facts.yaml`)
    else if (factNumber(fact.value) === null) {
      add(`rates.${key}`, `faktumet «${factId}» har ikke et tall i value`)
    }
  }

  // Etappene på kartet (layout/world.yaml, links) som `link` og `thenLink` peker på.
  const worldLinks = graph.layout.world ? new Set(graph.layout.world.links.map((l) => l.id)) : null
  const link = (path: string, id: string | undefined) => {
    if (id !== undefined && worldLinks && !worldLinks.has(id)) {
      add(path, `finner ingen etappe «${id}» under links i layout/world.yaml`)
    }
  }

  const choices = new Map(choicesOf(journey).map((choice) => [choice.id, choice]))
  const ids = new Set<string>()
  const stageIds = new Set(journey.stages.map((stage) => stage.id))
  const switches = new Set<string>()
  const checkWhen = (path: string, when: Record<string, string> | undefined) => {
    for (const [choiceId, optionId] of Object.entries(when ?? {})) {
      const choice = choices.get(choiceId)
      if (!choice) add(`${path}.${choiceId}`, `finner ikke valget «${choiceId}» i reisen`)
      else if (!choice.options.some((option) => option.id === optionId)) {
        add(`${path}.${choiceId}`, `valget «${choiceId}» har ikke alternativet «${optionId}»`)
      }
    }
  }

  journey.stages.forEach((stage, s) => {
    const at = `stages[${s}]`
    pathway(`${at}.pathway`, stage.pathway)
    checkWhen(`${at}.when`, stage.when)
    stage.steps.forEach((step, t) => {
      const path = `${at}.steps[${t}]`
      const id = stepId(step)
      if (ids.has(id)) add(path, `trinnet «${id}» står to ganger i reisen. Gi det et eget id`)
      ids.add(id)
      if ('reaction' in step) {
        reaction(`${path}.reaction`, step.reaction)
        pathway(`${path}.pathway`, step.pathway)
        if (step.follow !== undefined) {
          metabolite(`${path}.follow`, step.follow)
          // Med en etappe før eller etter reaksjonen følger markøren etappen, og `follow`
          // ville blitt borte uten at noe sa fra.
          if (step.fromLink !== undefined || step.thenLink !== undefined) {
            add(`${path}.follow`, '«follow» kan ikke stå sammen med «fromLink» eller «thenLink»')
          }
          const products = graph.reactions
            .get(step.reaction)
            ?.participants.filter((p) => p.side === 'out')
            .map((p) => p.m)
          if (products && !products.includes(step.follow)) {
            add(`${path}.follow`, `«${step.follow}» er ikke et produkt i «${step.reaction}»`)
          }
        }
        link(`${path}.fromLink`, step.fromLink)
        link(`${path}.thenLink`, step.thenLink)
        step.per?.forEach((key, i) => metabolite(`${path}.per[${i}]`, key))
        step.settle?.forEach((entry, i) => {
          metabolite(`${path}.settle[${i}].carrier`, entry.carrier)
          if (!(entry.rate in journey.rates)) {
            add(`${path}.settle[${i}].rate`, `«${entry.rate}» står ikke under rates`)
          }
        })
        const known = graph.reactions.get(step.reaction)?.core?.mustKnow.length
        step.know?.forEach((index, i) => {
          if (known !== undefined && index >= known) {
            add(`${path}.know[${i}]`, `reaksjonen har bare ${known} «må kunne»-punkter`)
          }
        })
        return
      }
      switch (step.kind) {
        case 'place':
        case 'summary':
          metabolite(`${path}.at`, step.at)
          break
        case 'transport':
          link(`${path}.link`, step.link)
          if (step.lead) {
            pathway(`${path}.lead.pathway`, step.lead.pathway)
            metabolite(`${path}.lead.to`, step.lead.to)
          }
          break
        case 'choice': {
          metabolite(`${path}.at`, step.at)
          const options = new Set(step.options.map((option) => option.id))
          if (options.size !== step.options.length)
            add(`${path}.options`, 'to alternativer har samme id')
          if (step.preset && !options.has(step.preset)) {
            add(`${path}.preset`, `«${step.preset}» er ikke et av alternativene`)
          }
          step.options.forEach((option, i) => {
            pathway(`${path}.options[${i}].pathway`, option.pathway)
            reaction(`${path}.options[${i}].preview`, option.preview)
          })
          break
        }
        case 'pathway': {
          metabolite(`${path}.per`, step.per)
          const choice = step.from !== undefined ? choices.get(step.from) : undefined
          if (step.pathway !== undefined) pathway(`${path}.pathway`, step.pathway)
          else if (!choice) add(`${path}.from`, `finner ikke valget «${step.from}» i reisen`)
          else if (choice.options.some((option) => !option.pathway)) {
            add(`${path}.from`, `alle alternativene i «${step.from}» må ha en vei (pathway)`)
          }
          if (step.expand) switches.add(step.expand)
          // `inner` nevner bare reaksjoner i den faste veien, eller i en av veiene valget kan gi.
          if (step.inner) {
            const ways =
              step.pathway !== undefined
                ? [step.pathway]
                : (choice?.options ?? []).map((option) => option.pathway ?? '')
            const reactions = new Set(
              ways.flatMap((id) => (graph.pathways.get(id)?.steps ?? []).map((s) => s.reaction)),
            )
            for (const [id, inner] of Object.entries(step.inner)) {
              const at = `${path}.inner.${id}`
              if (!reactions.has(id)) {
                add(
                  at,
                  step.pathway !== undefined
                    ? `«${id}» er ikke et trinn i veien «${step.pathway}»`
                    : `«${id}» er ikke et trinn i veiene valget gir`,
                )
              }
              if (inner.endAt) metabolite(`${at}.endAt`, inner.endAt)
              const known = graph.reactions.get(id)?.core?.mustKnow.length
              inner.know?.forEach((index, i) => {
                if (known !== undefined && index >= known) {
                  add(`${at}.know[${i}]`, `reaksjonen har bare ${known} «må kunne»-punkter`)
                }
              })
            }
          }
          break
        }
      }
    })
  })

  journey.checks.forEach((check, c) => {
    check.stages?.forEach((stage, i) => {
      if (!stageIds.has(stage)) add(`checks[${c}].stages[${i}]`, `finner ingen etappe «${stage}»`)
    })
    if (check.row && !journey.ledger.some((row) => row.key === check.row)) {
      add(`checks[${c}].row`, `finner ingen rad «${check.row}» i ledger`)
    }
    checkWhen(`checks[${c}].total`, check.total)
  })
  return problems
}

const journeyFiles = import.meta.glob<string>('/content/journeys/*.{yaml,yml}', {
  query: '?raw',
  import: 'default',
  eager: true,
})

const cache = new WeakMap<Graph, JourneyLoad>()

/** Reisene i repoet, kontrollert mot innholdet i `graph`. Regnes ut én gang per graf. */
export function loadJourneys(graph: Graph): JourneyLoad {
  let result = cache.get(graph)
  if (!result) {
    result = parseJourneys(journeyFiles, graph)
    cache.set(graph, result)
  }
  return result
}
