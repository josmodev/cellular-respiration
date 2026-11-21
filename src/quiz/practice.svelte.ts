// Øvingsøkten i kartet som tilstand (Svelte 5 runes). Logikken ligger i session.ts, og
// grensesnittet i src/quiz/ui/RecallTask.svelte (oppgavelinjen) og
// src/map/rail/PracticePanel.svelte (verktøyet «Øv»). MapView setter masken og pauser
// reisen ut fra tilstanden her.
//
//   session  økten, eller null. Byttes ut helt (ren tilstand fra session.ts).
//   paused   økten er lukket uten å avsluttes: «Fortsett øvingen →» i statuslinjen.
//
// Økten lagres ikke: den varer til siden lukkes. Det som teller, lagres underveis av
// progress.svelte.ts. Temaet du sist øvde på, huskes i nettleseren (per enhet, i
// try/catch), så Øv-panelet kan åpne der neste gang.
import { roundFinished, type Session } from './session'

const LAST_AREA_KEY = 'metabolismekart:ov:sist-tema'
/**
 * Satt i `sessionStorage` (per fane) mens en økt finnes. Står den der når siden lastes, ble en
 * økt borte ved omlastingen, og kartet sier fra i stedet for at den forsvinner stille.
 */
export const OPEN_SESSION_KEY = 'metabolismekart:ov:okt'

function readOpenSession(): boolean {
  try {
    const was = window.sessionStorage.getItem(OPEN_SESSION_KEY) !== null
    window.sessionStorage.removeItem(OPEN_SESSION_KEY)
    return was
  } catch {
    return false
  }
}

function writeOpenSession(open: boolean): void {
  try {
    if (open) window.sessionStorage.setItem(OPEN_SESSION_KEY, '1')
    else window.sessionStorage.removeItem(OPEN_SESSION_KEY)
  } catch {
    // Uten lagring sies det bare ikke fra etter omlasting.
  }
}

function readLastArea(): string | null {
  try {
    const value = window.localStorage.getItem(LAST_AREA_KEY)
    return value && /^[a-z0-9-]+$/.test(value) ? value : null
  } catch {
    return null
  }
}

class PracticeStore {
  session = $state.raw<Session | null>(null)
  paused = $state(false)
  /**
   * Kartet viste navnene mens oppgaven sto (masken ble tatt bort under pausen: en reise,
   * en annen visning). Oppgaven flyttes da bakerst når økten fortsetter (session.postpone).
   */
  exposed = $state(false)
  /**
   * Det som var skrevet, men ikke sendt, per oppgave (SPEC 2.0: kladden hører til oppgaven).
   * En oppgave som flyttes bakerst, tar kladden med seg, og en annen oppgave får den aldri.
   */
  #drafts = new Map<string, string>()
  /** Temaet du sist øvde på, eller null. */
  lastArea = $state<string | null>(typeof window === 'undefined' ? null : readLastArea())
  /** En økt ble borte da siden ble lastet på nytt (se OPEN_SESSION_KEY). Leses én gang. */
  #lostOnReload = typeof window === 'undefined' ? false : readOpenSession()

  /** Sant første gang den spørres når en økt gikk tapt ved omlasting. */
  takeLostOnReload(): boolean {
    const lost = this.#lostOnReload
    this.#lostOnReload = false
    return lost
  }

  /** En økt står på kartet nå (ikke på pause). */
  get active(): boolean {
    return this.session !== null && !this.paused
  }

  /** Start en ny økt (en ny runde eller bolk). En økt som sto på pause, erstattes. */
  start(session: Session): void {
    this.session = session
    this.paused = false
    this.exposed = false
    this.#drafts.clear()
    if (session.areaId) this.#remember(session.areaId)
    writeOpenSession(true)
  }

  /** Bytt ut økten (svar, neste oppgave, neste bolk). */
  update(session: Session): void {
    if (this.session === null) return
    this.session = session
    // Når oppsummeringen står, er alt lagret: en omlasting da mister ingenting, og skal ikke
    // si at økten ble avsluttet (SPEC 5.7-kontrollen, Ø8).
    writeOpenSession(!roundFinished(session))
  }

  /** Lukk uten å avslutte: merket «Fortsett øvingen →» står igjen. */
  pause(): void {
    if (this.session !== null) this.paused = true
  }

  resume(): void {
    if (this.session !== null) this.paused = false
  }

  /** Avslutt økten. */
  end(): void {
    writeOpenSession(false)
    this.session = null
    this.paused = false
    this.exposed = false
    this.#drafts.clear()
  }

  /**
   * Ta vare på kladden til en oppgave når oppgavelinjen fjernes (pause, et ark over den på
   * telefon). `item` er oppgavens egen id i økten (nøkkelen, og om den er en gjentakelse).
   */
  keepDraft(item: string, text: string): void {
    if (this.session === null || text === '') this.#drafts.delete(item)
    else this.#drafts.set(item, text)
  }

  /** Kladden til oppgaven, eller tom tekst. Den gis bare én gang. */
  takeDraft(item: string): string {
    const text = this.#drafts.get(item) ?? ''
    this.#drafts.delete(item)
    return text
  }

  #remember(areaId: string): void {
    this.lastArea = areaId
    try {
      window.localStorage.setItem(LAST_AREA_KEY, areaId)
    } catch {
      // Lagring er slått av. Temaet huskes da bare til siden lukkes.
    }
  }
}

export const practice = new PracticeStore()

/**
 * Det som skal gjøres opp når siden lukkes eller lastes på nytt. Lytteren står også når kartet
 * er forlatt for en annen visning (økten er da bare på pause), så et spørsmål med stikkordene
 * vist ikke kan ses uten spor.
 */
let onLeave: (() => void) | null = null
let listening = false

export function settleOnPageHide(settle: () => void): void {
  onLeave = settle
  if (listening || typeof window === 'undefined') return
  listening = true
  window.addEventListener('pagehide', () => onLeave?.())
}
