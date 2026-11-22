<!--
  Trinn 3 «Forstå», runde A og B, i oppgavelinjen (SPEC.md §2.4): «Hva skjer når …».

    A  Med ringer    kartet setter nummererte ringer ved enzymene oppgaven gjelder (MapPin).
                     Du velger + aktiveres, ⊣ hemmes eller – påvirkes ikke per ring. Valget
                     tegnes ved enzymet i nøytral farge. Teller ikke.
    B  Uten ringer   samme betingelse. Du klikker enzymene som påvirkes (på kartet eller i
                     listen) og setter + eller ⊣. Teller (`regitem:…`).

  «Svar» retter alle radene samtidig, én linje per rad. I runde B lagres radene (`reg:…`) og
  oppgaven (`regitem:…`) med en gang, uten begrunnelsen (alt riktig = `hard`), så en økt som
  avsluttes etter «Svar», har lagret det tellende forsøket. En rad med feil henter frem
  reguleringskortet for trinnet når du har møtt det (SPEC 2.7). Så spør linjen «Hvorfor?» om
  én rad (styrende trinn først): du tenker, trykker «Vis», leser notatet fra innholdet og
  vurderer deg selv (Hadde den ikke · Delvis · Hadde den), eller hopper over. «Hadde den» på
  en oppgave med alt riktig gjør vurderingen om til `good` (samme forsøk, ikke et nytt).

  Første gang i trinnet vises én oppgave løst (`intro` med `example`): ringer, tegn og
  forklaringer står åpne, og den vurderes ikke.

  Ordlyd fra innholdet: fasiten, `contested` (godtas, notatet med merket «tillegg»),
  `induction`/`repression` («mengden enzym øker/synker»), vev og isoform under navnet.

  Props
    graph        innholdet
    stairs       trappen i pensum hittil (stair.ts)
    theme        temaets veier i pensum hittil (masken gjelder dem)
    drawn        er trinnet tegnet på kartet?
    bottom       avstanden fra linjen til kartets underkant
    inset        (bindes) hvor mye av kartets nedre kant linjen dekker
    pins         (bindes) merkene ved enzymene på kartet (ringene og tegnene)
    onround      start en runde i trinn 3 (tema, runde)
    onfit        vis temaet på kartet (runde B: det ville røpe svaret å fly til enzymene)
    onfitreactions  vis disse trinnene på kartet (ringene, de rettede radene)
    onclose      lukk uten å avslutte («Fortsett øvingen →»)
    onescape     Esc i linjen (lukker «Les mer» først)
    onend        avslutt økten
-->
<script lang="ts">
  import { onDestroy, tick, untrack } from 'svelte'
  import type { MapPin } from '../../map/pins'
  import type { Graph } from '../../model/graph'
  import { app } from '../../store/app.svelte'
  import { loadCatalog } from '../catalog'
  import { practice } from '../practice.svelte'
  import { stairOfArea } from '../practiceStart'
  import { displayName, PRACTICE_UI, STEP3_ROUND_NAMES } from '../practiceText'
  import { stairProgressOf } from '../progress'
  import { quizProgress } from '../progress.svelte'
  import type { SrsState } from '../scheduler'
  import {
    type Checked,
    checkRoundA,
    checkRoundB,
    clickedReaction,
    conditionHeadline,
    EFFECT_WORDS,
    enzymeChoices,
    examQuestionForItem,
    explanationLines,
    expectedText,
    inTheme,
    notLectured,
    pullKeysForRows,
    regItemOf,
    regulationElsewhere,
    rowReservationNote,
    rowReservations,
    ringsOf,
    rowName,
    rowSource,
    scoresOf,
    type Sign,
    SIGN_MARKS,
    tissuesText,
    whyRow,
  } from '../regTask'
  import { regulatorNames } from '../cardTask'
  import { conditionText, type RegulationRow } from '../regulation'
  import {
    advance,
    checkItem,
    chunkFinished,
    countsInRound,
    currentItem,
    position,
    rateWhy,
    roundTally,
    type Session,
    showWhy,
    skipIntro,
    skipWhy,
    WHY_GRADES,
    type WhyGrade,
    whyDone,
  } from '../session'
  import {
    READY_THRESHOLD,
    type Round,
    roundAfter,
    stairStatus,
    STEP_NAMES,
    STEP_ROUNDS,
    type Stairs,
    type StepNo,
  } from '../stair'
  import TaskBar from './TaskBar.svelte'

  interface Props {
    graph: Graph
    stairs: Stairs
    theme: readonly string[]
    drawn: (reaction: string) => boolean
    bottom?: number
    inset?: number
    pins?: MapPin[]
    onround: (areaId: string, round: Round) => void
    /** Start et annet trinn (tema, trinn): «Trinn 4 →» i oppsummeringen. */
    onstart?: (areaId: string, step: StepNo) => void
    onfit?: () => void
    /** Vis trinnene på kartet. Gir `false` når ikke alle fikk plass i bildet. */
    onfitreactions?: (reactions: string[]) => boolean | void
    onclose: () => void
    onescape?: () => void
    onend: () => void
  }

  let {
    graph,
    stairs,
    theme,
    drawn,
    bottom = 0,
    inset = $bindable(0),
    pins = $bindable([]),
    onround,
    onstart,
    onfit,
    onfitreactions,
    onclose,
    onescape,
    onend,
  }: Props = $props()

  const catalog = loadCatalog()
  const SIGNS_A: readonly Sign[] = ['activates', 'inhibits', 'none']
  const SIGNS_B: readonly Sign[] = ['activates', 'inhibits']

  let bar = $state<TaskBar>()
  let mainButton = $state<HTMLButtonElement>()
  let whyBox = $state<HTMLElement>()

  /**
   * «Hvorfor?» skal synes uten rulling (telefon: linjen er høyst 30 % av høyden): står boksen
   * ikke helt i kroppen av linjen, rulles kroppen så spørsmålet står øverst.
   */
  function bringWhy(): void {
    const box = whyBox?.closest('.tb-body')
    if (!whyBox || !box) return
    const inner = box.getBoundingClientRect()
    const rect = whyBox.getBoundingClientRect()
    if (rect.bottom > inner.bottom) box.scrollTop += Math.max(0, rect.top - inner.top - 2)
  }

  /**
   * Etter «Svar» skal de rettede radene (✓/✗) være det første som synes (telefon, 320 × 568):
   * kroppen av linjen rulles så listen står øverst. «Hvorfor?» står under, og rulles frem
   * når den vises (bringWhy).
   */
  let rowsBox = $state<HTMLElement>()
  function bringRows(): void {
    const box = rowsBox?.closest('.tb-body')
    if (!rowsBox || !box) return
    const inner = box.getBoundingClientRect()
    const rect = rowsBox.getBoundingClientRect()
    box.scrollTop += rect.top - inner.top - 2
  }

  const session = $derived(practice.session as Session)
  const round = $derived<Round>(session.round ?? 'A')
  const counting = $derived(countsInRound(3, round))
  const uptoWeek = $derived(quizProgress.settings.uptoWeek)
  const stair = $derived(stairOfArea(stairs, session.areaId))
  const areaName = $derived(stair?.area.name.nb ?? '')

  /** Løst eksempel (første gang i trinnet): oppgaven som vises løst, ellers null. */
  const example = $derived(session.intro?.kind === 'example' ? session.intro.key : null)
  const entry = $derived(example ? null : currentItem(session))
  const itemKey = $derived(example ?? entry?.key ?? null)
  const item = $derived(itemKey ? regItemOf(catalog, itemKey, uptoWeek) : null)
  const phase = $derived(session.phase)
  const finished = $derived(!example && chunkFinished(session))
  const rings = $derived(item ? ringsOf(item, drawn) : [])
  const why = $derived(item ? whyRow(item) : null)

  /**
   * Oppgaven som står: kladden (tegnene som er satt, men ikke sendt) hører til den. En
   * oppgave som flyttes bakerst (session.postpone), tar kladden med seg.
   */
  const itemId = $derived(
    `${session.seed}:3${round}:${itemKey ?? ''}:${entry?.repeat ?? false}:${example ? 'x' : ''}`,
  )

  /** Tegnene som er satt: reaksjons-id → tegn (runde A: per ring, runde B: per klikk). */
  let answers = $state<Record<string, Sign>>({})
  /** Runde B: de klikkede trinnene i den rekkefølgen de ble klikket (også uten tegn ennå). */
  let picked = $state<string[]>([])
  /** Runde A: raden som er i fokus (telefon: den eneste som vises). */
  let activeRow = $state(0)
  let showList = $state(false)
  /** Forklaringen som er åpen (én om gangen), som reaksjons-id. */
  let openRow = $state<string | null>(null)
  let missNote = $state<string | null>(null)
  /** Runde B: kortene en feil hentet frem, og de som bare anbefales (ikke møtt før). */
  let pulledNames = $state<string[]>([])
  let recommendedNames = $state<string[]>([])
  /** Runde B: «Svar» uten valgte enzymer ber om ett trykk til. */
  let confirmEmpty = $state(false)
  /**
   * Runde B: svaret er lagret ved «Svar» (uten begrunnelsen). Tilstanden før svaret og
   * tidspunktet, så «Hadde den» kan gjøre vurderingen om (quizProgress.regrade).
   */
  let saved: { key: string; before: SrsState | undefined; at: Date; score: number } | null = null

  interface Draft {
    answers: Record<string, Sign>
    picked: string[]
    activeRow: number
  }

  function restore(id: string): void {
    const text = practice.takeDraft(id)
    let draft: Draft | null
    try {
      draft = text ? (JSON.parse(text) as Draft) : null
    } catch {
      draft = null
    }
    answers = draft?.answers ?? {}
    picked = draft?.picked ?? []
    activeRow = draft?.activeRow ?? 0
  }

  let draftFor = untrack(() => itemId)
  untrack(() => restore(itemId))
  onDestroy(() => {
    if (session.phase.kind === 'ask' && (picked.length > 0 || Object.keys(answers).length > 0)) {
      practice.keepDraft(draftFor, JSON.stringify({ answers, picked, activeRow }))
    }
    pins = []
  })

  const progress = $derived(quizProgress.saved)
  const statuses = $derived(
    stair ? stairStatus(stair, stairProgressOf(progress, stair.area.id), new Date()) : [],
  )
  const passedSteps = $derived(
    statuses.filter((status) => status.state === 'passed').map((status) => status.step),
  )
  const status3 = $derived(statuses[2])

  const where = $derived(
    example
      ? `${PRACTICE_UI.where(areaName, 3, STEP_NAMES[3], null)} · ${PRACTICE_UI.exampleWhere}`
      : session.review
        ? PRACTICE_UI.reviewWhere(PRACTICE_UI.where(areaName, 3, STEP_NAMES[3], null))
        : PRACTICE_UI.where(areaName, 3, STEP_NAMES[3], round),
  )
  /** Hodet på telefon: bare trinn og runde (plassen står i tillegg). */
  const whereShort = $derived(
    session.review
      ? PRACTICE_UI.reviewWhere(PRACTICE_UI.whereShort(3, null))
      : PRACTICE_UI.whereShort(3, example ? null : round),
  )
  const positionText = $derived.by(() => {
    if (example || finished) return null
    const place = position(session)
    return place ? PRACTICE_UI.position(place.at, place.of) : PRACTICE_UI.repeatPosition
  })

  /* ---------- rettingen ---------- */

  /** Tegnene som er rettet (fra økten), eller fasiten i det løste eksempelet. */
  const checked = $derived.by((): Checked | null => {
    if (!item) return null
    if (example) {
      return checkRoundA(
        item,
        Object.fromEntries(item.rows.map((row) => [row.reaction.id, row.expected])),
      )
    }
    if (phase.kind !== 'checked') return null
    return round === 'A'
      ? checkRoundA(item, phase.answers)
      : checkRoundB(item, phase.answers, elsewhere)
  })
  const whyState = $derived(phase.kind === 'checked' ? phase.why : null)
  const complete = $derived(
    item
      ? round === 'A'
        ? item.rows.every((row) => answers[row.reaction.id] !== undefined)
        : picked.every((reaction) => answers[reaction] !== undefined)
      : false,
  )

  function nameOfReaction(reaction: string): string {
    const row = item?.rows.find((candidate) => candidate.reaction.id === reaction)
    if (row) return fullRowLabel(row)
    // Har enzymet flere trinn i temaet (PEPCK i cytosol og i mitokondriet), står trinnet med.
    const choice = choices.find((candidate) => candidate.reaction === reaction)
    if (choice) return choice.sublabel ? `${choice.label} (${choice.sublabel})` : choice.label
    const enzymeId = graph.reactions.get(reaction)?.enzyme
    const enzyme = enzymeId ? graph.enzymes.get(enzymeId) : undefined
    return enzyme ? displayName(enzyme.name) : reaction
  }

  function rowLabel(row: RegulationRow): string {
    return displayName(rowName(row))
  }

  /**
   * Navnet med presiseringen når navnet ikke er nok (PFK-2/FBPase-2: hvilken av enzymets
   * reaksjoner). Ellers står samme navn på to rader med motsatt fasit.
   */
  function fullRowLabel(row: RegulationRow): string {
    return row.sublabel ? `${rowLabel(row)} (${row.sublabel})` : rowLabel(row)
  }

  /* ---------- kartet ---------- */

  const ringNumber = $derived(
    new Map(rings.map((ring) => [ring.row.reaction.id, ring.number] as const)),
  )

  // Merkene ved enzymene: ringene og tegnene (runde A), tegnene på det du har klikket
  // (runde B), og etter retting fasiten med ✓ eller ✗.
  $effect(() => {
    const out: MapPin[] = []
    const drawnPin = (reaction: string) => drawn(reaction)
    if (item && checked && (example || phase.kind === 'checked')) {
      for (const result of checked.rows) {
        const reaction = result.row.reaction.id
        if (!drawnPin(reaction)) continue
        const number = round === 'A' || example ? (ringNumber.get(reaction) ?? null) : null
        // Feil: det du valgte → det riktige («–→⊣✗»), så tegnet ikke kan leses som ditt valg.
        const wrongGiven = !example && !result.ok
        const given = result.given ? SIGN_MARKS[result.given] : '·'
        out.push({
          reaction,
          number: number === null ? '' : String(number),
          sign: wrongGiven
            ? `${given}→${SIGN_MARKS[result.row.expected]}`
            : SIGN_MARKS[result.row.expected],
          verdict: example ? '' : result.ok ? '✓' : '✗',
          tone: example ? 'ask' : result.ok ? 'right' : 'wrong',
          label: wrongGiven
            ? `${fullRowLabel(result.row)}: ${PRACTICE_UI.pinWrong(
                expectedText(result.row),
                result.given ? EFFECT_WORDS[result.given] : null,
              )}`
            : `${fullRowLabel(result.row)}: ${expectedText(result.row)}`,
        })
      }
      for (const extra of checked.extras) {
        if (!drawnPin(extra.reaction)) continue
        out.push({
          reaction: extra.reaction,
          number: '',
          sign: SIGN_MARKS[extra.given],
          verdict: '',
          tone: 'ask',
          label: `${nameOfReaction(extra.reaction)}: ${extraText(extra)}`,
        })
      }
    } else if (item && phase.kind === 'ask' && !finished) {
      if (round === 'A') {
        rings.forEach((ring, at) => {
          if (ring.number === null) return
          const sign = answers[ring.row.reaction.id]
          out.push({
            reaction: ring.row.reaction.id,
            number: String(ring.number),
            sign: sign ? SIGN_MARKS[sign] : '',
            verdict: '',
            tone: at === activeRow ? 'active' : 'ask',
            label: `${ring.number}: ${fullRowLabel(ring.row)}${sign ? `, ${EFFECT_WORDS[sign]}` : ''}`,
          })
        })
      } else {
        for (const reaction of picked) {
          if (!drawnPin(reaction)) continue
          const sign = answers[reaction]
          out.push({
            reaction,
            number: '',
            sign: sign ? SIGN_MARKS[sign] : '?',
            verdict: '',
            tone: 'ask',
            label: `${nameOfReaction(reaction)}${sign ? `: ${EFFECT_WORDS[sign]}` : ''}`,
          })
        }
      }
    }
    untrack(() => {
      pins = out
    })
  })

  function ringReactions(): string[] {
    return rings.filter((ring) => ring.number !== null).map((ring) => ring.row.reaction.id)
  }

  function showRings(): void {
    const ids = ringReactions()
    if (ids.length === 0) onfit?.()
    else onfitreactions?.(ids)
  }

  /**
   * Etter retting: de rettede trinnene (og det du klikket) i det frie området over linjen.
   * Får de ikke plass i bildet (runde B: radene kan ligge langt fra hverandre), sier linjen
   * det (`offscreen`), så det ikke ser ut som om svaret mangler.
   */
  function showChecked(result: Checked): void {
    const ids = [
      ...result.rows.map((row) => row.row.reaction.id),
      ...result.extras.map((extra) => extra.reaction),
    ].filter((id) => drawn(id))
    offscreen = false
    if (ids.length === 0) onfit?.()
    else offscreen = onfitreactions?.(ids) === false
  }
  /** De rettede radene fikk ikke alle plass i bildet (se showChecked). */
  let offscreen = $state(false)

  // Ny oppgave: tegnene tømmes (eller kladden hentes), overskriften tar fokus, og kartet viser
  // ringene (runde A, eksempelet) eller temaet (runde B).
  const showKey = $derived(`${itemId}:${session.at}:${practice.active}:${finished}`)
  $effect(() => {
    void showKey
    untrack(() => {
      if (itemId !== draftFor) {
        restore(itemId)
        draftFor = itemId
      }
      openRow = null
      offscreen = false
      missNote = null
      showList = false
      confirmEmpty = false
      if (session.phase.kind === 'ask') {
        pulledNames = []
        recommendedNames = []
      }
      app.setMaskPanel(false)
      app.select(null)
      if (finished) void tick().then(() => onfit?.())
      else if (example) void tick().then(showRings)
      else if (session.phase.kind === 'checked' && checked) {
        const result = checked
        void tick().then(() => showChecked(result))
      } else if (round === 'A') void tick().then(showRings)
      else void tick().then(() => onfit?.())
      void tick().then(() => bar?.focusHeading())
    })
  })

  /* ---------- tegnene ---------- */

  function choose(reaction: string, sign: Sign, at: number): void {
    if (session.phase.kind !== 'ask') return
    answers = { ...answers, [reaction]: sign }
    // Telefon: neste rad uten tegn står.
    const next = item?.rows.findIndex(
      (candidate, i) => i > at && answers[candidate.reaction.id] === undefined,
    )
    if (next !== undefined && next >= 0) activeRow = next
    else activeRow = at
  }

  function pick(reaction: string): void {
    if (session.phase.kind !== 'ask') return
    missNote = null
    confirmEmpty = false
    if (!picked.includes(reaction)) picked = [...picked, reaction]
  }

  function setSign(reaction: string, sign: Sign): void {
    if (session.phase.kind !== 'ask') return
    answers = { ...answers, [reaction]: sign }
  }

  function unpick(reaction: string): void {
    picked = picked.filter((id) => id !== reaction)
    const rest = { ...answers }
    delete rest[reaction]
    answers = rest
  }

  const choices = $derived(round === 'B' ? enzymeChoices(graph, theme) : [])
  /**
   * Runde B: er temaets veier tegnet (stair.ts, `drawn`)? Ellers velges enzymene i listen,
   * som da står åpen.
   */
  const themeOnMap = $derived(
    (stair?.drawn ?? false) && choices.some((choice) => drawn(choice.reaction)),
  )

  // Et klikk på kartet: runde A velger ringen, runde B legger enzymet til. Et klikk fra før
  // linjen ble montert (før en pause), er alt behandlet.
  let lastClick = untrack(() => app.maskClick?.seq ?? 0)
  $effect(() => {
    const click = app.maskClick
    if (!click || click.seq === lastClick) return
    lastClick = click.seq
    untrack(() => {
      if (!item || example || session.phase.kind !== 'ask') return
      const reaction = clickedReaction(graph, theme, click)
      if (round === 'A') {
        const at = reaction ? item.rows.findIndex((row) => row.reaction.id === reaction) : -1
        if (at >= 0) activeRow = at
        return
      }
      if (!reaction) {
        missNote = PRACTICE_UI.clickMiss
        return
      }
      if (!inTheme(graph, theme, reaction)) {
        missNote = PRACTICE_UI.outsideTheme
        return
      }
      pick(reaction)
    })
  })

  /* ---------- svar, «Hvorfor?» og neste ---------- */

  /** Det innholdet sier om regulatoren på et trinn som ikke er rad i oppgaven. */
  const elsewhere = (reaction: string) =>
    item ? regulationElsewhere(graph, catalog.index, item.regulator.id, reaction) : null

  function check(): void {
    if (!item || !entry || session.phase.kind !== 'ask' || !complete) return
    // Runde B uten valgte enzymer: ett trykk til, så «0 av …» ikke kommer av et uhell.
    if (round === 'B' && picked.length === 0 && !confirmEmpty) {
      confirmEmpty = true
      return
    }
    const given: Record<string, Sign> = {}
    if (round === 'A') {
      for (const row of item.rows) given[row.reaction.id] = answers[row.reaction.id]
    } else {
      for (const reaction of picked) given[reaction] = answers[reaction]
    }
    const result = round === 'A' ? checkRoundA(item, given) : checkRoundB(item, given, elsewhere)
    // Runde A teller ikke: bare dagstelleren (én gang per oppgave og dag).
    if (!counting && !entry.repeat) quizProgress.practice([item.id])
    // Runde B teller: forsøket lagres nå, uten begrunnelsen. «Hadde den» gjør det om.
    if (counting) save(result, entry.repeat)
    practice.update(checkItem(session, result.score, given))
    void tick().then(() => {
      mainButton?.focus({ preventScroll: true })
      bringRows()
      // Linjen er blitt høyere av tilbakemeldingen: kartet flyr først når den nye høyden er
      // målt, så de rettede radene havner i det frie området over linjen.
      requestAnimationFrame(() => {
        showChecked(result)
        // Merket om rader utenfor bildet står over radene: rull til toppen av svaret igjen.
        void tick().then(bringRows)
      })
    })
  }

  function revealWhy(): void {
    practice.update(showWhy(session))
    void tick().then(() => {
      bar?.focusHeading()
      bringWhy()
    })
  }

  /**
   * Runde B: radene og oppgaven lagres ved «Svar», uten begrunnelsen (alt riktig = `hard`).
   * En rad med feil henter frem reguleringskortet for trinnet (SPEC 2.7, høyst to), når det
   * er møtt før. Ellers anbefales det.
   */
  function save(result: Checked, repeat: boolean): void {
    if (!item) return
    const now = new Date()
    const before = Object.hasOwn(quizProgress.saved.cards, item.id)
      ? quizProgress.saved.cards[item.id]
      : undefined
    quizProgress.answer(scoresOf(item, result), now, { [item.id]: { justified: false } })
    saved = { key: item.id, before, at: now, score: result.score }
    pulledNames = []
    recommendedNames = []
    if (result.score < 1 && !repeat) {
      const keys = pullKeysForRows(result, (key) => stairs.tasks.has(key))
      const pulled = keys.length > 0 ? quizProgress.pullForward(keys, now) : []
      const named = (key: string) => nameOfReaction(key.split(':').at(-1) ?? '')
      pulledNames = pulled.map(named)
      recommendedNames = keys.filter((key) => !pulled.includes(key)).map(named)
    }
  }

  function grade(value: WhyGrade): void {
    if (!item || !entry || session.phase.kind !== 'checked' || session.phase.why !== 'shown') {
      return
    }
    // «Hadde den» med alt riktig: samme forsøk, nå med begrunnelsen (`good`).
    if (counting && value === 'had' && saved?.key === item.id && saved.score >= 1) {
      quizProgress.regrade(
        saved.key,
        saved.before,
        'regitem',
        saved.score,
        { justified: true },
        saved.at,
      )
    }
    saved = null
    practice.update(rateWhy(session, value))
    void tick().then(() => mainButton?.focus({ preventScroll: true }))
  }

  /** «Hopp over» i «Hvorfor?»: svaret står lagret uten begrunnelsen. */
  function skip(): void {
    if (session.phase.kind !== 'checked') return
    saved = null
    practice.update(skipWhy(session))
    void tick().then(() => mainButton?.focus({ preventScroll: true }))
  }

  function next(): void {
    if (!whyDone(session)) return
    const moved = advance(session)
    if (chunkFinished(moved)) roundDone()
    practice.update(moved)
  }

  /** Runden er ferdig: høyeste runde nådd, og (runde B) bestått når kravene holder. */
  function roundDone(): void {
    if (!stair) return
    const reached = roundAfter(3, round)
    // Dagens repetisjon repeterer; den flytter ikke trappen (`stairs[tema].round`).
    if (reached && !session.review) quizProgress.reachRound(stair.area.id, 3, reached)
    if (!counting) return
    const now = new Date()
    const after = stairStatus(stair, stairProgressOf(quizProgress.saved, stair.area.id), now)[2]
    if (after?.passesNow) quizProgress.passStep(stair.area.id, 3, now)
  }

  function startAfterExample(): void {
    if (!stair) return
    quizProgress.markExample(stair.area.id, 3)
    practice.update(skipIntro(session))
  }

  function readMore(row: RegulationRow): void {
    app.flyTo({ kind: 'reaction', id: row.reaction.id })
    app.setMaskPanel(true)
  }

  function toggleRow(reaction: string): void {
    openRow = openRow === reaction ? null : reaction
  }

  /* ---------- tastene ---------- */

  /** Enter svarer, viser begrunnelsen og går videre. 1–3 vurderer begrunnelsen. */
  function key(event: KeyboardEvent): boolean {
    if (event.ctrlKey || event.metaKey || event.altKey) return false
    const target = event.target as HTMLElement | null
    if (target?.closest('input, textarea, select, [contenteditable]')) return false
    // Tegnknappene er valg, ikke handlinger: Enter på et valgt tegn svarer (SPEC 2.0).
    const onControl = target?.closest('button:not(.sign), a, [role="button"], summary') != null
    const enter = event.key === 'Enter' && !onControl
    if (example) {
      if (!enter) return false
      startAfterExample()
      return true
    }
    if (!item) return false
    if (session.phase.kind === 'ask') {
      if (!enter || !complete) return false
      check()
      return true
    }
    if (session.phase.kind !== 'checked') return false
    if (session.phase.why === 'ask' && (enter || (event.key === ' ' && !onControl))) {
      revealWhy()
      return true
    }
    if (session.phase.why === 'shown' && /^[1-3]$/.test(event.key)) {
      grade(WHY_GRADES[Number(event.key) - 1])
      return true
    }
    if (whyDone(session) && enter) {
      next()
      return true
    }
    return false
  }

  // Tastene virker også når fokus står på kartet (ikke i et panel eller skjema).
  function onwindowkey(event: KeyboardEvent): void {
    if (event.defaultPrevented || !practice.active) return
    const target = event.target as HTMLElement | null
    if (target?.closest('.flyout-slot, .dp-panel, .tb')) return
    if (key(event)) event.preventDefault()
  }

  /* ---------- tekstene ---------- */

  const headline = $derived(item ? conditionHeadline(item) : '')
  const exam = $derived(item ? examQuestionForItem(catalog, item, uptoWeek) : null)
  const whyName = $derived(why ? rowLabel(why) : '')
  /** Teksten for et klikk uten rad i oppgaven: hva innholdet sier om det, eller ingenting. */
  function extraText(extra: Checked['extras'][number]): string {
    const found = extra.elsewhere
    if (!found) return PRACTICE_UI.extraRow
    return PRACTICE_UI.extraElsewhere(
      found.area,
      found.expected ? EFFECT_WORDS[found.expected] : null,
    )
  }

  const footText = $derived.by(() => {
    if (phase.kind !== 'checked') return ''
    if (!counting) return PRACTICE_UI.footNotCounting(round)
    if (phase.score < 1) return PRACTICE_UI.footRegWrong
    return phase.why === 'had' ? PRACTICE_UI.footRegCounts : PRACTICE_UI.footRegHard
  })

  /* ---------- oppsummeringen ---------- */

  const tally = $derived(roundTally(session))
  const nextRound = $derived(roundAfter(3, round))
  const crossed = $derived(
    counting && session.valueBefore < READY_THRESHOLD && (status3?.value ?? 0) >= READY_THRESHOLD,
  )
</script>

<svelte:window onkeydown={onwindowkey} />

{#snippet signButtons(
  reaction: string,
  label: string,
  at: number,
  signs: readonly Sign[],
  current: Sign | undefined,
)}
  <span class="signs" role="radiogroup" aria-label={label} style:--n={signs.length}>
    {#each signs as sign (sign)}
      <button
        type="button"
        role="radio"
        class="sign"
        class:on={current === sign}
        aria-checked={current === sign}
        title={PRACTICE_UI.signTitles[sign]}
        onclick={() => (round === 'A' ? choose(reaction, sign, at) : setSign(reaction, sign))}
      >
        <b aria-hidden="true">{SIGN_MARKS[sign]}</b>
        <span class="word">{PRACTICE_UI.signLabels[sign]}</span>
      </button>
    {/each}
  </span>
{/snippet}

{#snippet explanation(row: RegulationRow)}
  {@const names = regulatorNames(graph, row.reaction)}
  {@const fullNote = rowReservationNote(row, names)}
  <div class="expl">
    {#if row.entries.length === 0 && item}
      <p class="muted">{PRACTICE_UI.noRegulation(conditionText(item))}</p>
    {/if}
    {#each explanationLines(row) as line, i (i)}
      <p>
        {#if line.head}<strong>{line.head}.</strong>{/if}
        {line.note}
        {#if line.via}<span class="via">{line.via}</span>{/if}
      </p>
    {/each}
    {#if row.entries.length > 0 && row.entries.every((entry) => entry.note.trim() === '')}
      <p class="muted">{PRACTICE_UI.noNote}</p>
    {/if}
    {#each rowReservations(row, names) as reservation, i (i)}
      <p class="contested">
        <span class="chip" title={PRACTICE_UI.reservationTitle}>{PRACTICE_UI.addition}</span>
        {reservation}
      </p>
    {/each}
    {#if fullNote}
      <details class="fullnote">
        <summary>{PRACTICE_UI.reservationMore}</summary>
        <p>{fullNote}</p>
      </details>
    {/if}
    <p class="src">
      <span>
        {rowSource(graph, row) ??
          (row.entries.length === 0 ? PRACTICE_UI.noSourceNone : PRACTICE_UI.noSource)}
      </span>
      {#if drawn(row.reaction.id)}
        <button
          type="button"
          class="link"
          title={PRACTICE_UI.readMoreTitle}
          onclick={() => readMore(row)}
        >
          {PRACTICE_UI.readMore}
        </button>
      {/if}
    </p>
  </div>
{/snippet}

<TaskBar
  bind:this={bar}
  bind:inset
  label={PRACTICE_UI.bar}
  {where}
  {whereShort}
  position={positionText}
  step={3 as StepNo}
  passed={passedSteps}
  {bottom}
  {onclose}
  {onescape}
  onkey={key}
>
  <div
    class="rounds"
    role="group"
    aria-label={PRACTICE_UI.rounds}
    style:display={session.review ? 'none' : undefined}
  >
    {#each STEP_ROUNDS[3] as letter (letter)}
      <button
        type="button"
        class:on={letter === round && !example}
        aria-current={letter === round && !example ? 'step' : undefined}
        onclick={() => onround(session.areaId, letter)}
      >
        {letter}
        {STEP3_ROUND_NAMES[letter]}{letter !== 'A' ? ` ${PRACTICE_UI.roundCounts}` : ''}
      </button>
    {/each}
  </div>

  {#if finished}
    <div class="sum" role="status">
      {#if tally.total === 0}
        <p class="big">{PRACTICE_UI.exampleEmpty}</p>
      {:else if !counting}
        <p class="big">{PRACTICE_UI.summaryRoundA(tally.correct, tally.total)}</p>
      {:else}
        <p class="big">
          {PRACTICE_UI.summaryCounting(
            tally.correct,
            tally.total,
            3,
            session.valueBefore,
            status3?.value ?? 0,
          )}
        </p>
        <p>
          {status3?.state === 'passed' ? PRACTICE_UI.summaryPassed(3) : PRACTICE_UI.summaryMissing3}
        </p>
      {/if}
    </div>
  {:else if item}
    {#if example}<p class="lead">{PRACTICE_UI.exampleLead}</p>{/if}
    <p class="bq" class:answered={phase.kind === 'checked'}>
      {#if round === 'B' && !example}{PRACTICE_UI.promptB(headline)}{:else}<span class="full">
          {PRACTICE_UI.promptA(headline)}
        </span><span class="cond">{headline}.</span>{/if}
    </p>

    {#if checked}
      <!-- Rettet (eller løst eksempel): én linje per rad, forklaringen ett trykk unna. Etter
           «Svar» rulles linjen hit (bringRows). -->
      <div class="checked-top" bind:this={rowsBox}></div>
      {#if offscreen && !example}
        <!-- Bred skjerm: over radene, så det ikke ser ut som om et svar mangler på kartet. -->
        <p class="note offscreen wide-only">{PRACTICE_UI.offscreen}</p>
      {/if}
      <ul class="fbrows" role="status">
        {#each checked.rows as result (result.row.key)}
          {@const row = result.row}
          {@const number = round === 'A' || example ? ringNumber.get(row.reaction.id) : null}
          {@const open = example !== null || openRow === row.reaction.id}
          <li class:wrong={!result.ok}>
            <p class="fbline">
              {#if !example}
                <span class:ok={result.ok} class:bad={!result.ok}>{result.ok ? '✓' : '✗'}</span>
              {/if}
              {#if number}<span class="num">{number}</span>{/if}
              <b>{rowLabel(row)}</b>{#if row.sublabel}<small>
                  {` (${row.sublabel})`}
                </small>{/if}{#if row.tissues.length > 0}<small>
                  {` ${tissuesText(row)}`}
                </small>{/if}:
              {expectedText(row)}
              {#if !result.ok}
                <span class="given">
                  · {result.given
                    ? PRACTICE_UI.givenSign(EFFECT_WORDS[result.given])
                    : PRACTICE_UI.notFound}
                </span>
              {/if}
              {#if !example}
                <button
                  type="button"
                  class="link expl-toggle"
                  class:marked={!result.ok}
                  aria-expanded={open}
                  onclick={() => toggleRow(row.reaction.id)}
                >
                  <span class="wide-only">{PRACTICE_UI.explain}</span>
                  <span class="narrow-only">{PRACTICE_UI.explainNarrow}</span>
                </button>
              {/if}
            </p>
            {#if result.accepted}
              <p class="sub">
                {notLectured(row) ? PRACTICE_UI.acceptedNotLectured : PRACTICE_UI.acceptedContested}
              </p>
            {/if}
            {#if row.contested}
              <p class="contested">
                <span class="chip" title={PRACTICE_UI.additionTitle}>{PRACTICE_UI.addition}</span>
                {#if !notLectured(row)}<strong>{PRACTICE_UI.contestedLead}</strong>{/if}
                {row.contested}
              </p>
            {/if}
            {#if open}{@render explanation(row)}{/if}
          </li>
        {/each}
        {#each checked.extras as extra (extra.reaction)}
          <li class="extra">
            <p class="fbline">
              <span class="muted">·</span>
              <b>{nameOfReaction(extra.reaction)}</b><span class="given">
                {` (${SIGN_MARKS[extra.given]})`}
              </span>: {extraText(extra)}
            </p>
          </li>
        {/each}
      </ul>

      {#if offscreen && !example}
        <!-- Telefon: under radene, så de rettede radene er det første som synes. -->
        <p class="note offscreen narrow-only">{PRACTICE_UI.offscreen}</p>
      {/if}
      {#if why && example}
        <div class="why done">
          <p class="sub">{PRACTICE_UI.exampleWhyLead}</p>
          <p class="whyq">{PRACTICE_UI.whyPrompt(item.regulator.name.nb, whyName)}</p>
          <p class="sub">{PRACTICE_UI.exampleWhyAnswer}</p>
        </div>
      {/if}
      {#if why && !example}
        <div class="why" class:done={whyState !== 'ask'} bind:this={whyBox}>
          <p class="whyq">
            {PRACTICE_UI.whyPrompt(item.regulator.name.nb, whyName)}
            {#if whyState === 'ask'}<span class="think">{PRACTICE_UI.whyThink}</span>{/if}
          </p>
          {#if whyState !== 'ask'}{@render explanation(why)}{/if}
          {#if whyState === 'missed' || whyState === 'partly' || whyState === 'had'}
            <p class="sub">{PRACTICE_UI.whyRated(PRACTICE_UI.whyGrades[whyState])}</p>
          {:else if whyState === 'skipped'}
            <p class="sub">{counting ? PRACTICE_UI.whySkipped : PRACTICE_UI.whySkippedFree}</p>
          {/if}
        </div>
      {/if}

      {#if exam && !example}
        <p class="up">{PRACTICE_UI.examLine(exam.askedRepeatedly, exam.points)}</p>
      {/if}
      {#if !example && (whyState === 'ask' || !why)}
        <!-- Kilden står alltid i tilbakemeldingen (SPEC 2.0): raden «Hvorfor?» spør om. Etter
             «Vis» står den i forklaringen. -->
        <p class="src">{(why ? rowSource(graph, why) : null) ?? PRACTICE_UI.noSource}</p>
      {/if}
      {#if pulledNames.length > 0}
        <p class="rep">{PRACTICE_UI.pulledReg(pulledNames.join(', '))}</p>
      {/if}
      {#if recommendedNames.length > 0}
        <p class="rep">{PRACTICE_UI.recommendedReg(recommendedNames.join(', '))}</p>
      {/if}
    {:else if round === 'A'}
      <p class="note hint">
        {rings.some((ring) => ring.number !== null) ? PRACTICE_UI.ringHint : PRACTICE_UI.noRings}
      </p>
      <div class="rownav narrow-only">
        <button
          type="button"
          class="btn quiet"
          aria-label={PRACTICE_UI.prevRow}
          disabled={activeRow === 0}
          onclick={() => (activeRow = Math.max(0, activeRow - 1))}
        >
          ‹
        </button>
        {#if rings[activeRow]}
          {@const ring = rings[activeRow]}
          <span class="rowname">
            <span class="num" class:off={ring.number === null}>{ring.number ?? '–'}</span>
            <b>{fullRowLabel(ring.row)}</b>
            {#if ring.row.tissues.length > 0}<small>{tissuesText(ring.row)}</small>{/if}
            <small>{PRACTICE_UI.rowOf(activeRow + 1, item.rows.length)}</small>
          </span>
        {/if}
        <button
          type="button"
          class="btn quiet"
          aria-label={PRACTICE_UI.nextRow}
          disabled={activeRow >= item.rows.length - 1}
          onclick={() => (activeRow = Math.min(item.rows.length - 1, activeRow + 1))}
        >
          ›
        </button>
      </div>
      <ol class="rows ringrows">
        {#each rings as ring, at (ring.row.key)}
          <li class:active={at === activeRow}>
            <span class="num" class:off={ring.number === null}>{ring.number ?? '–'}</span>
            <span class="name">
              <b>{rowLabel(ring.row)}</b>
              {#if ring.row.sublabel}<small>{ring.row.sublabel}</small>{/if}
              {#if ring.row.tissues.length > 0}<small>{tissuesText(ring.row)}</small>{/if}
              {#if ring.number === null}<small class="offmap">{PRACTICE_UI.rowNotDrawn}</small>{/if}
            </span>
            {@render signButtons(
              ring.row.reaction.id,
              rowLabel(ring.row),
              at,
              SIGNS_A,
              answers[ring.row.reaction.id],
            )}
          </li>
        {/each}
      </ol>
    {:else}
      <p class="note" class:hint={themeOnMap}>
        {themeOnMap ? PRACTICE_UI.clickHint : PRACTICE_UI.themeNotOnMap}
      </p>
      {#if missNote}<p class="miss" role="status">{missNote}</p>{/if}
      {#if picked.length === 0}
        <p class="note">{PRACTICE_UI.nonePicked}</p>
      {:else}
        <ul class="rows" aria-label={PRACTICE_UI.picked}>
          {#each picked as reaction (reaction)}
            <li>
              <span class="name"><b>{nameOfReaction(reaction)}</b></span>
              {@render signButtons(
                reaction,
                nameOfReaction(reaction),
                0,
                SIGNS_B,
                answers[reaction],
              )}
              <button
                type="button"
                class="x"
                title={PRACTICE_UI.removeTitle(nameOfReaction(reaction))}
                aria-label={PRACTICE_UI.removeTitle(nameOfReaction(reaction))}
                onclick={() => unpick(reaction)}
              >
                ×
              </button>
            </li>
          {/each}
        </ul>
      {/if}
      <button
        type="button"
        class="link"
        aria-expanded={showList || !themeOnMap}
        hidden={!themeOnMap}
        onclick={() => (showList = !showList)}
      >
        {showList ? PRACTICE_UI.listHide : PRACTICE_UI.listShow}
      </button>
      {#if showList || !themeOnMap}
        <div class="list" role="group" aria-label={PRACTICE_UI.listLabel}>
          {#each choices as choice (choice.reaction)}
            <button
              type="button"
              class="pick"
              aria-pressed={picked.includes(choice.reaction)}
              onclick={() =>
                picked.includes(choice.reaction) ? unpick(choice.reaction) : pick(choice.reaction)}
            >
              {choice.label}{#if choice.sublabel}<small>{choice.sublabel}</small>{/if}
            </button>
          {/each}
        </div>
      {/if}
    {/if}
  {:else}
    <p class="bq">{PRACTICE_UI.empty}</p>
  {/if}

  {#snippet foot()}
    {#if finished}
      {#if crossed}
        <button type="button" class="btn primary" onclick={() => onstart?.(session.areaId, 4)}>
          {PRACTICE_UI.toStep4}
        </button>
      {/if}
      {#if nextRound && nextRound !== round}
        <button
          type="button"
          class="btn"
          class:primary={!crossed}
          onclick={() => onround(session.areaId, nextRound)}
        >
          {PRACTICE_UI.toRound(nextRound)}
        </button>
      {/if}
      <button type="button" class="btn" onclick={() => onround(session.areaId, round)}>
        {PRACTICE_UI.again}
      </button>
      <span class="grow"></span>
      <button type="button" class="btn" onclick={onend}>{PRACTICE_UI.done}</button>
    {:else if example}
      <span class="grow"></span>
      <button type="button" class="btn primary" bind:this={mainButton} onclick={startAfterExample}>
        {PRACTICE_UI.exampleStart(round)} <kbd>Enter</kbd>
      </button>
    {:else if phase.kind === 'ask'}
      {#if round === 'A' && rings[activeRow]}
        <!-- Telefon: tegnene for raden som står, i foten, så de alltid synes (SPEC §7). -->
        <div class="foot-signs narrow-only">
          {@render signButtons(
            rings[activeRow].row.reaction.id,
            rowLabel(rings[activeRow].row),
            activeRow,
            SIGNS_A,
            answers[rings[activeRow].row.reaction.id],
          )}
        </div>
      {/if}
      <span
        class="grow foot-note"
        class:warn={confirmEmpty}
        role={confirmEmpty ? 'status' : undefined}
      >
        {#if !complete}{round === 'A'
            ? PRACTICE_UI.chooseAll
            : PRACTICE_UI.needSign}{:else if confirmEmpty}{PRACTICE_UI.confirmEmpty}{/if}
      </span>
      <button type="button" class="btn primary" disabled={!complete} onclick={check}>
        {PRACTICE_UI.check} <kbd>Enter</kbd>
      </button>
    {:else if phase.kind === 'checked' && phase.why === 'ask'}
      <span class="grow foot-note">
        {counting ? PRACTICE_UI.whyNeeded : PRACTICE_UI.whyNeededFree}
      </span>
      <button
        type="button"
        class="btn"
        title={counting ? PRACTICE_UI.whySkipTitle : PRACTICE_UI.whySkipTitleFree}
        onclick={skip}
      >
        {PRACTICE_UI.whySkip}
      </button>
      <button type="button" class="btn primary" bind:this={mainButton} onclick={revealWhy}>
        {PRACTICE_UI.whyShow} <kbd>Enter</kbd>
      </button>
    {:else if phase.kind === 'checked' && phase.why === 'shown'}
      <div class="grades" role="group" aria-label={PRACTICE_UI.whyGradesLabel}>
        {#each WHY_GRADES as value, i (value)}
          <button
            type="button"
            class="btn grade {value}"
            title={PRACTICE_UI.whyGradeTitles[value]}
            onclick={() => grade(value)}
          >
            <kbd>{i + 1}</kbd>
            {PRACTICE_UI.whyGrades[value]}
          </button>
        {/each}
      </div>
    {:else if phase.kind === 'checked'}
      <span class="grow foot-note">{footText}</span>
      <button type="button" class="btn primary" bind:this={mainButton} onclick={next}>
        {PRACTICE_UI.next} → <kbd>Enter</kbd>
      </button>
    {/if}
  {/snippet}
</TaskBar>

<style>
  p {
    margin: 0;
  }

  .rounds {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
    margin: var(--space-1-5) 0 0;
  }

  .rounds button {
    padding: 0 var(--space-2);
    border: 1px solid var(--paper-rule);
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    white-space: nowrap;
    cursor: pointer;
  }

  .rounds button:hover {
    border-color: var(--ink-soft);
  }

  .rounds button.on {
    border-color: var(--ink);
    color: var(--ink);
    font-weight: var(--weight-semibold);
  }

  .lead {
    margin: var(--space-1-5) 0 0;
    color: var(--ink);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-semibold);
  }

  .bq .cond {
    display: none;
  }

  .bq {
    margin: var(--space-1-5) 0 var(--space-1);
    color: var(--ink);
    font-size: var(--fs-base);
    font-weight: var(--weight-semibold);
    line-height: var(--lh-base);
  }

  .note,
  .muted,
  .sub,
  .up,
  .src {
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .note {
    margin: 0 0 var(--space-1);
  }

  .miss {
    margin: 0 0 var(--space-1);
    color: var(--inhibitor);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .rows {
    display: grid;
    gap: var(--space-1);
    margin: var(--space-0-5) 0 var(--space-1);
    padding: 0;
    list-style: none;
  }

  .rows li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1) var(--space-2);
    padding: var(--space-1) var(--space-1);
    border-radius: var(--radius-md);
  }

  .rows li.active {
    background: color-mix(in oklab, var(--ink) 6%, transparent);
  }

  /* Som ringen på kartet: fylt blekk med papirtall. */
  .num {
    display: inline-grid;
    flex: none;
    place-items: center;
    width: 20px;
    height: 20px;
    border: 1.6px solid var(--ink);
    border-radius: var(--radius-full);
    background: var(--ink);
    color: var(--paper-solid);
    font-weight: var(--weight-bold);
    font-size: var(--fs-xs);
    line-height: 1;
    font-family: var(--font-ui);
  }

  .num.off {
    border-style: dashed;
    border-color: var(--paper-edge);
    background: transparent;
    color: var(--text-muted);
  }

  .name {
    display: flex;
    flex: 1 1 160px;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 var(--space-1-5);
    min-width: 0;
  }

  .name small,
  .fbline small {
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .offmap {
    font-style: italic;
  }

  .signs {
    display: inline-flex;
    flex: none;
    gap: var(--space-1);
  }

  .sign {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    padding: var(--space-0-5) var(--space-2);
    border: 1px solid var(--paper-edge);
    border-radius: var(--radius-full);
    background: var(--paper-solid);
    color: var(--ink);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    white-space: nowrap;
    cursor: pointer;
  }

  .sign b {
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .sign.on {
    border-color: var(--ink);
    background: var(--ink);
    color: var(--paper-solid);
    font-weight: var(--weight-semibold);
  }

  .x {
    width: 26px;
    height: 26px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--text-muted);
    font-size: var(--fs-base);
    line-height: var(--lh-base);
    cursor: pointer;
  }

  .x:hover {
    color: var(--ink);
  }

  .list {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
    margin: var(--space-1) 0;
  }

  .pick {
    display: inline-flex;
    flex-direction: column;
    align-items: flex-start;
    padding: var(--space-0-5) var(--space-2);
    border: 1px solid var(--paper-rule);
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--ink);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    text-align: left;
    cursor: pointer;
  }

  .pick small {
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .pick[aria-pressed='true'] {
    border-color: var(--ink);
    font-weight: var(--weight-semibold);
  }

  .fbrows {
    display: grid;
    gap: var(--space-1);
    margin: var(--space-0-5) 0 var(--space-1);
    padding: var(--space-1-5) 0 0;
    border-top: 1px solid var(--paper-rule);
    list-style: none;
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .fbline {
    line-height: 1.4;
  }

  .fbline .num {
    width: 17px;
    height: 17px;
    margin-right: var(--space-1);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    vertical-align: 1px;
  }

  .ok {
    color: var(--activator);
    font-weight: var(--weight-semibold);
  }

  .bad {
    color: var(--inhibitor);
    font-weight: var(--weight-semibold);
  }

  .given {
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .expl-toggle {
    margin-left: var(--space-1-5);
  }

  .expl-toggle.marked {
    color: var(--inhibitor);
  }

  .contested {
    margin: var(--space-0-5) 0;
    padding: var(--space-1) var(--space-2);
    border-left: 3px solid var(--draft-border);
    border-radius: 0 var(--radius-md) var(--radius-md) 0;
    background: var(--paper-2);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  /* «tillegg»: utenfor forelesningen, fiolett som i panelet (SPEC 1.2). */
  .chip {
    margin-right: var(--space-1);
    padding: 0 var(--space-1-5);
    border: 1px solid transparent;
    border-radius: var(--radius-md);
    background: var(--violet-bg);
    color: var(--violet-fg);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-semibold);
    white-space: nowrap;
  }

  .expl {
    margin: var(--space-0-5) 0 var(--space-1) var(--space-6);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .expl p {
    margin: 0 0 var(--space-0-5);
  }

  .via {
    display: block;
    color: var(--text-muted);
  }

  .why {
    margin: var(--space-1) 0;
    padding: var(--space-1) var(--space-2);
    border: 1px solid var(--ink);
    border-radius: var(--radius-md);
  }

  .why .expl {
    margin-left: 0;
  }

  .whyq {
    color: var(--ink);
    font-weight: var(--weight-semibold);
  }

  .think {
    color: var(--text-muted);
    font-weight: var(--weight-regular);
  }

  .up::before {
    content: '↑ ';
    color: var(--ink);
    font-weight: var(--weight-bold);
  }

  .rep {
    margin: var(--space-1) 0 var(--space-0-5);
    padding: var(--space-1) var(--space-2);
    border-radius: var(--radius-md);
    background: var(--draft-bg);
    color: var(--draft-text);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .src {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-0-5) var(--space-2);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .link {
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-semibold);
    text-decoration: underline;
    text-underline-offset: 2px;
    cursor: pointer;
  }

  .sum {
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .sum p {
    margin: 0 0 var(--space-1);
  }

  .sum .big {
    margin: var(--space-1-5) 0 var(--space-1);
    color: var(--ink);
    font-weight: var(--weight-semibold);
    font-size: var(--fs-base);
    line-height: var(--lh-base);
    font-family: var(--font-ui);
  }

  .grades {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: var(--space-1-5);
  }

  .btn {
    padding: var(--space-1) var(--space-3);
    border: 1px solid var(--paper-edge);
    border-radius: var(--radius-md);
    background: var(--paper-solid);
    color: var(--ink);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    font-weight: var(--weight-semibold);
    text-decoration: none;
    white-space: nowrap;
    cursor: pointer;
  }

  .btn:hover:not(:disabled) {
    border-color: var(--ink);
  }

  .btn:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .btn.primary {
    border-color: var(--c-action);
    background: var(--c-action);
    color: var(--c-action-text);
  }

  .btn.primary:hover:not(:disabled) {
    border-color: var(--c-action-hover);
    background: var(--c-action-hover);
  }

  .btn.quiet {
    background: transparent;
  }

  .grade.missed {
    border-bottom: 3px solid var(--inhibitor);
  }

  .grade.partly {
    border-bottom: 3px solid var(--rate-limiting);
  }

  .grade.had {
    border-bottom: 3px solid var(--activator);
  }

  kbd {
    padding: 0 var(--space-1);
    border: 1px solid currentColor;
    border-radius: var(--radius-sm);
    font-weight: var(--weight-regular);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-family: var(--font-ui);
    opacity: 0.6;
  }

  .grow {
    flex: 1;
  }

  .foot-note {
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .foot-note.warn {
    color: var(--ink);
    font-weight: var(--weight-semibold);
  }

  .narrow-only {
    display: none;
  }

  .rownav {
    align-items: center;
    gap: var(--space-1-5);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .rowname {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 var(--space-1-5);
    min-width: 0;
  }

  /* Lange enzymnavn brytes ved stavelser (lang="nb"), ikke midt i et vilkårlig tegn. */
  .rowname b {
    overflow-wrap: break-word;
    hyphens: auto;
  }

  .rowname small {
    color: var(--text-muted);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .name b {
    overflow-wrap: break-word;
    hyphens: auto;
  }

  /*
   * Telefon (SPEC §7): runde A viser én rad om gangen med tre store knapper. Rundevalget står
   * i foten og i Øv-panelet. Tilbakemeldingen er én linje per rad.
   */
  @media (max-width: 720px) {
    .rounds,
    .hint,
    .wide-only,
    .bq.answered {
      display: none;
    }

    .narrow-only {
      display: inline;
    }

    .rownav.narrow-only {
      display: flex;
    }

    .bq {
      display: -webkit-box;
      overflow: hidden;
      margin: var(--space-1) 0 var(--space-0-5);
      font-size: var(--fs-sm);
      line-height: var(--lh-sm);
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      line-clamp: 2;
    }

    /* Runde A: betingelsen alene, så raden får plassen («Hva skjer …» sier tegnene). */
    .bq .full {
      display: none;
    }

    .bq .cond {
      display: inline;
    }

    /* Runde A: raden som står, i raden med pilene; tegnene står i foten. */
    .ringrows {
      display: none;
    }

    .rownav .btn {
      min-height: 32px;
      padding: 0 var(--space-2);
    }

    .foot-signs.narrow-only {
      display: block;
      flex: 1 1 auto;
      min-width: 0;
    }

    .foot-signs .signs {
      display: grid;
      grid-template-columns: repeat(var(--n, 3), minmax(0, 1fr));
      width: 100%;
    }

    .foot-signs .sign {
      flex-direction: column;
      gap: 0;
      padding: var(--space-0-5);
      font-size: var(--fs-xs);
      line-height: var(--lh-xs);
    }

    .foot-signs .sign b {
      font-size: var(--fs-base);
      line-height: var(--lh-base);
    }

    .foot-signs + .foot-note {
      display: none;
    }

    /* Runde B: navnet, de to tegnene og × på én linje. */
    ul.rows li {
      flex-wrap: nowrap;
    }

    ul.rows .name {
      flex: 1 1 auto;
    }

    ul.rows .sign .word {
      display: none;
    }

    ul.rows .sign {
      min-width: 44px;
      font-size: var(--fs-base);
      line-height: var(--lh-base);
    }

    .sign {
      justify-content: center;
      min-height: 44px;
      white-space: normal;
    }

    .btn,
    .x {
      min-height: 44px;
    }

    .grades {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }

    .grades .btn {
      padding: var(--space-1);
      white-space: normal;
    }

    .expl {
      margin-left: 0;
    }

    /* Én linje per rad (SPEC §7): ✓ eller ✗, navnet og riktig svar. */
    .fbline .given {
      display: none;
    }

    .fbrows {
      font-size: var(--fs-sm);
      line-height: var(--lh-sm);
    }

    kbd {
      display: none;
    }
  }

  @media (pointer: coarse) {
    kbd {
      display: none;
    }
  }

  .fullnote {
    margin: var(--space-0-5) 0;
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
  }

  .fullnote summary {
    color: var(--accent);
    font-weight: var(--weight-semibold);
    cursor: pointer;
  }

  .fullnote p {
    margin: var(--space-1) 0 0;
    color: var(--text-muted);
  }
</style>
