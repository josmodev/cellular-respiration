// Synkroniseringen som tilstand for grensesnittet (Svelte 5 runes), og koblingen til
// nettleserens hendelser. Logikken ligger i syncEngine.ts (docs/synkronisering.md).
//
//   oppstart                 finnes synkronisering? Er enheten koblet: hent og flett
//   fanen synlig igjen       hent og flett (høyst hvert 5. minutt)
//   endring i fremdriften    send 3 min etter siste endring (bare endringer gjort i denne
//                            fanen; en annen fane sender sine selv)
//   fanen skjules            hent, flett og send straks (ikke mens det ventes etter en feil)
//   nettet tilbake           prøv igjen
//   `#/ov?synk=<kode>`       koden tas ut av adressen med en gang og venter på bekreftelse
//                            på Øv-siden (`linkCode`)
//
// Bare én fane synkroniserer om gangen: hver runde kjøres under en Web Lock
// (`navigator.locks`). Uten Web Locks kjøres den med en gang.
import { quizProgress } from './progress.svelte'
import { browserStorage } from './progressStorage'
import { createSyncApi } from './syncApi'
import { takeSyncParam } from './syncCode'
import { SYNC_STATE_KEY, SyncEngine, type SyncSnapshot } from './syncEngine'

const inBrowser = typeof window !== 'undefined'

/** Navnet på låsen som holder synkroniseringen til én fane om gangen. */
export const SYNC_LOCK_NAME = 'metabolismekart:synk'

/**
 * Kjører `run` under Web Lock-låsen når nettleseren har den, ellers med en gang. Er låsen
 * tatt av en annen fane, kalles `onWait` før det ventes (så siden kan si det).
 */
export function withSyncLock<T>(run: () => Promise<T>, onWait?: () => void): Promise<T> {
  try {
    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined
    if (locks && typeof locks.request === 'function') {
      // Først uten å vente: er låsen ledig, kjøres runden straks; ellers sies det fra, og så
      // ventes det i kø som vanlig.
      return locks.request(SYNC_LOCK_NAME, { ifAvailable: true }, async (lock) => {
        if (lock) return run()
        onWait?.()
        return locks.request(SYNC_LOCK_NAME, run)
      }) as Promise<T>
    }
  } catch {
    // Låsen finnes ikke her (eldre nettleser, sperret): kjør uten.
  }
  return run()
}

class QuizSyncStore {
  snapshot = $state<SyncSnapshot>({
    status: 'checking',
    message: null,
    connected: false,
    name: null,
    syncedAt: null,
    dirty: false,
  })
  /** Kode fra en lenke (`#/ov?synk=…`) som venter på bekreftelse. Står aldri i adressen. */
  linkCode = $state<string | null>(null)

  readonly engine: SyncEngine

  constructor() {
    const storage = inBrowser ? browserStorage() : null
    this.engine = new SyncEngine({
      api: createSyncApi(),
      storage,
      progress: () => {
        // En annen fane kan ha skrevet uten at hendelsen er kommet ennå.
        quizProgress.reread()
        return quizProgress.saved
      },
      readOnly: () => quizProgress.readOnly,
      merge: (remote, reference) => quizProgress.mergeRemote(remote, reference),
      replace: (remote) => quizProgress.replaceWith(remote),
      lock: withSyncLock,
    })
    this.snapshot = this.engine.snapshot
    this.engine.subscribe((snapshot) => (this.snapshot = snapshot))
    if (!inBrowser) return
    this.#takeLink()
    quizProgress.onChange((origin) => {
      if (origin === 'local') this.engine.notifyLocalChange()
    })
    try {
      window.addEventListener('hashchange', () => this.#takeLink())
      window.addEventListener('online', () => this.engine.onOnline())
      window.addEventListener('storage', (event) => {
        if (event.key === SYNC_STATE_KEY || event.key === null) this.engine.reloadState()
      })
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') this.engine.onHidden()
        else this.engine.onVisible()
      })
      window.addEventListener('pagehide', () => this.engine.onHidden())
    } catch {
      // Uten hendelsene synkroniseres det ved oppstart og med «Synkroniser nå».
    }
    void this.engine.start()
  }

  /** Koden i adressen tas ut straks, så den ikke blir stående i historikken eller deles videre. */
  #takeLink(): void {
    try {
      const { code, hash } = takeSyncParam(window.location.hash)
      if (code === null) return
      window.history.replaceState(window.history.state, '', hash === '' ? '#/ov' : hash)
      this.linkCode = code
    } catch {
      // Adressen kunne ikke leses eller endres: ingen lenke.
    }
  }

  get code(): string | null {
    return this.engine.code
  }
}

export type QuizSync = QuizSyncStore

export const quizSync = new QuizSyncStore()
