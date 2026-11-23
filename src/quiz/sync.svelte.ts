// Synkroniseringen som tilstand for grensesnittet (Svelte 5 runes), og koblingen til
// nettleserens hendelser. Logikken ligger i syncEngine.ts (docs/synkronisering.md).
//
//   oppstart                 finnes synkronisering? Er enheten koblet: hent og flett
//   fanen synlig igjen       hent og flett (høyst hvert 5. minutt)
//   endring i fremdriften    send om 60 s
//   fanen skjules            send straks (`keepalive`)
//   nettet tilbake           prøv igjen
//   `#/ov?synk=<kode>`       koden tas ut av adressen med en gang og venter på bekreftelse
//                            på Øv-siden (`linkCode`)
import { quizProgress } from './progress.svelte'
import { browserStorage } from './progressStorage'
import { createSyncApi } from './syncApi'
import { takeSyncParam } from './syncCode'
import { SYNC_STATE_KEY, SyncEngine, type SyncSnapshot } from './syncEngine'

const inBrowser = typeof window !== 'undefined'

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
      progress: () => quizProgress.saved,
      readOnly: () => quizProgress.readOnly,
      merge: (remote) => quizProgress.mergeRemote(remote),
      replace: (remote) => quizProgress.replaceWith(remote),
    })
    this.snapshot = this.engine.snapshot
    this.engine.subscribe((snapshot) => (this.snapshot = snapshot))
    if (!inBrowser) return
    this.#takeLink()
    quizProgress.onChange(() => this.engine.notifyLocalChange())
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
