<!--
  «Synkronisering» på Øv-siden (docs/synkronisering.md): lag en bruker, koble til med en kode
  eller en lenke (`#/ov?synk=<kode>`), se tilstanden, synkroniser nå, vis koden, koble fra og
  slett brukeren på tjeneren. Logikken ligger i src/quiz/syncEngine.ts; her er bare visningen.

  Finnes ikke tjeneren (lokal `npm run dev`, eller publisert uten Worker), står det én rolig
  linje, og resten av siden virker som før. En lenke med kode sendes da ingen steder.

  Tilstandslinjen er en `role="status"`-region, så skjermlesere får endringene. Når en
  bekreftelse åpnes (tilkobling, valg ved «Lag bruker», sletting), flyttes fokus dit.
-->
<script lang="ts">
  import { untrack } from 'svelte'
  import { SYNC_UI } from '../quiz/practiceText'
  import { quizSync } from '../quiz/sync.svelte'
  import { syncLink } from '../quiz/syncCode'
  import type { LocalChoice, LookupResult } from '../quiz/syncEngine'

  type Found = Extract<LookupResult, { ok: true }>

  const snapshot = $derived(quizSync.snapshot)

  let name = $state('')
  let codeInput = $state('')
  let busy = $state(false)
  let message = $state<string | null>(null)
  /** Brukeren som er slått opp og venter på bekreftelse. */
  let found = $state<Found | null>(null)
  /** Tilkoblingen kom fra en lenke. */
  let fromLink = $state(false)
  /** «Lag bruker» venter på svar om øvingen som ligger på enheten. */
  let createChoice = $state(false)
  /** Koden vises (etter «Lag bruker» eller «Vis koden»). */
  let showCode = $state(false)
  let justCreated = $state(false)
  let confirmDelete = $state(false)
  let copied = $state<string | null>(null)
  let section = $state<HTMLElement>()
  let confirmBox = $state<HTMLElement>()
  let choiceBox = $state<HTMLElement>()
  let deleteBox = $state<HTMLElement>()

  // En lenke (`#/ov?synk=…`): slå opp koden og spør før noe skjer. Venter til det er klart om
  // tjeneren finnes; finnes den ikke, glemmes koden uten å sendes noe sted (linjen om at
  // synkronisering ikke er satt opp, står alt).
  $effect(() => {
    const code = quizSync.linkCode
    const status = snapshot.status
    if (code === null || status === 'checking') return
    untrack(() => {
      quizSync.linkCode = null
      if (!quizSync.engine.available) return
      fromLink = true
      void lookup(code)
      section?.scrollIntoView({ block: 'start' })
    })
  })

  // Fokus til bekreftelsen når den åpnes.
  $effect(() => {
    if (found) untrack(() => confirmBox?.focus())
  })
  $effect(() => {
    if (createChoice) untrack(() => choiceBox?.focus())
  })
  $effect(() => {
    if (confirmDelete) untrack(() => deleteBox?.focus())
  })

  async function lookup(code: string): Promise<void> {
    message = null
    found = null
    busy = true
    try {
      const result = await quizSync.engine.lookup(code)
      if (result.ok) found = result
      else {
        message = result.message
        fromLink = false
      }
    } finally {
      busy = false
    }
  }

  function submitCode(event: SubmitEvent): void {
    event.preventDefault()
    if (codeInput.trim() === '') {
      message = SYNC_UI.codeMissing
      return
    }
    fromLink = false
    void lookup(codeInput)
  }

  async function connect(choice: LocalChoice): Promise<void> {
    if (!found) return
    busy = true
    try {
      const outcome = await quizSync.engine.connect(found, choice)
      message = outcome.message
      if (outcome.ok) {
        found = null
        fromLink = false
        codeInput = ''
      }
    } finally {
      busy = false
    }
  }

  function cancelConnect(): void {
    found = null
    fromLink = false
    message = null
  }

  function submitName(event: SubmitEvent): void {
    event.preventDefault()
    if (name.trim() === '') {
      message = SYNC_UI.nameMissing
      return
    }
    message = null
    if (quizSync.engine.createNeedsChoice()) createChoice = true
    else void create('merge')
  }

  async function create(choice: LocalChoice): Promise<void> {
    createChoice = false
    busy = true
    try {
      const outcome = await quizSync.engine.createUser(name, choice)
      if (outcome.ok) {
        name = ''
        showCode = true
        justCreated = true
        message = null
      } else {
        message = outcome.message
      }
    } finally {
      busy = false
    }
  }

  // Venter fanen på en annen fane, står «Venter på en annen fane …» i tilstandslinjen
  // (`queued`, en role="status"-region) til låsen er ledig.
  async function syncNow(): Promise<void> {
    message = null
    await quizSync.engine.syncNow()
  }

  async function disconnect(): Promise<void> {
    busy = true
    try {
      message = (await quizSync.engine.disconnect()).message
      showCode = false
      justCreated = false
      confirmDelete = false
    } finally {
      busy = false
    }
  }

  async function deleteUser(): Promise<void> {
    confirmDelete = false
    busy = true
    try {
      const outcome = await quizSync.engine.deleteUser()
      message = outcome.message
      if (outcome.ok) {
        showCode = false
        justCreated = false
      }
    } finally {
      busy = false
    }
  }

  function pageUrl(): string {
    return `${window.location.origin}${window.location.pathname}`
  }

  async function copy(text: string, what: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text)
      copied = what
    } catch {
      copied = null
      message = SYNC_UI.copyFailed
    }
  }

  /** «kl. 14.05», eller «22.11. kl. 14.05» når det ikke var i dag. */
  function when(iso: string): string {
    const date = new Date(iso)
    if (Number.isNaN(date.getTime())) return ''
    const pad = (n: number) => String(n).padStart(2, '0')
    const time = `kl. ${pad(date.getHours())}.${pad(date.getMinutes())}`
    const today = new Date()
    return date.toDateString() === today.toDateString()
      ? time
      : `${date.getDate()}.${date.getMonth() + 1}. ${time}`
  }

  /** «Synkronisert» bare når ingenting venter på sending. */
  const pendingOnly = $derived(snapshot.status === 'synced' && snapshot.dirty)
  const label = $derived(pendingOnly ? SYNC_UI.statusPending : SYNC_UI.status[snapshot.status])
  const tone = $derived(
    snapshot.status === 'synced' && !pendingOnly
      ? 'tone-green'
      : snapshot.status === 'offline' ||
          snapshot.status === 'waiting' ||
          snapshot.status === 'paused'
        ? 'tone-amber'
        : snapshot.status === 'error'
          ? 'tone-red'
          : 'tone-neutral',
  )
  const code = $derived(snapshot.connected ? quizSync.code : null)
</script>

<section class="sync" aria-labelledby="ov-sync" bind:this={section}>
  <h2 id="ov-sync">{SYNC_UI.heading}</h2>

  {#if snapshot.status === 'checking' && !snapshot.connected}
    <p class="small muted">{SYNC_UI.checking}</p>
  {:else if snapshot.status === 'unavailable' && !snapshot.connected}
    <p class="small muted">{snapshot.message}</p>
  {:else if !snapshot.connected}
    {#if snapshot.message && snapshot.status === 'disconnected'}
      <p class="small reason tone-red" role="status">{snapshot.message}</p>
    {/if}
    {#if found}
      <div
        class="box"
        role="group"
        aria-labelledby="sync-confirm"
        tabindex="-1"
        bind:this={confirmBox}
      >
        <p class="strong" id="sync-confirm">{SYNC_UI.confirmHeading(found.name)}</p>
        {#if fromLink}<p class="small muted">{SYNC_UI.confirmLink}</p>{/if}
        {#if found.needsChoice}
          <p class="small">{SYNC_UI.choiceConnect(found.name)}</p>
          <p class="small muted">{SYNC_UI.choiceAsideHelp}</p>
          <div class="row">
            <button
              type="button"
              class="btn primary"
              disabled={busy}
              onclick={() => connect('merge')}
            >
              {SYNC_UI.choiceMerge(found.name)}
            </button>
            <button type="button" class="btn" disabled={busy} onclick={() => connect('aside')}>
              {SYNC_UI.choiceAside}
            </button>
            <button type="button" class="btn quiet" disabled={busy} onclick={cancelConnect}>
              {SYNC_UI.cancel}
            </button>
          </div>
        {:else}
          <p class="small">
            {found.localHasProgress ? SYNC_UI.confirmMerge : SYNC_UI.confirmEmpty}
          </p>
          <div class="row">
            <button
              type="button"
              class="btn primary"
              disabled={busy}
              onclick={() => connect('merge')}
            >
              {SYNC_UI.confirmYes}
            </button>
            <button type="button" class="btn quiet" disabled={busy} onclick={cancelConnect}>
              {SYNC_UI.cancel}
            </button>
          </div>
        {/if}
        <p class="small muted">{SYNC_UI.trust}</p>
      </div>
    {:else}
      <p class="small muted intro">{SYNC_UI.intro}</p>
      <div class="ways">
        <form class="way" onsubmit={submitName}>
          <h3>{SYNC_UI.createHeading}</h3>
          <label>
            <span>{SYNC_UI.nameLabel}</span>
            <input
              type="text"
              bind:value={name}
              maxlength="40"
              placeholder={SYNC_UI.namePlaceholder}
              autocomplete="nickname"
            />
          </label>
          {#if createChoice}
            <div class="choice" tabindex="-1" bind:this={choiceBox}>
              <p class="small">{SYNC_UI.choiceCreate}</p>
              <p class="small muted">{SYNC_UI.choiceAsideHelp}</p>
            </div>
            <div class="row">
              <button
                type="button"
                class="btn primary"
                disabled={busy}
                onclick={() => create('merge')}
              >
                {SYNC_UI.choiceTake}
              </button>
              <button type="button" class="btn" disabled={busy} onclick={() => create('aside')}>
                {SYNC_UI.choiceAside}
              </button>
              <button
                type="button"
                class="btn quiet"
                disabled={busy}
                onclick={() => (createChoice = false)}
              >
                {SYNC_UI.cancel}
              </button>
            </div>
          {:else}
            <div class="row">
              <button type="submit" class="btn primary" disabled={busy}>
                {SYNC_UI.createButton}
              </button>
            </div>
          {/if}
          <p class="small muted">{SYNC_UI.trust}</p>
        </form>
        <form class="way" onsubmit={submitCode}>
          <h3>{SYNC_UI.connectHeading}</h3>
          <label>
            <span>{SYNC_UI.codeLabel}</span>
            <input
              type="text"
              class="mono"
              bind:value={codeInput}
              placeholder={SYNC_UI.codePlaceholder}
              autocomplete="off"
              autocapitalize="off"
              autocorrect="off"
              spellcheck="false"
            />
          </label>
          <div class="row">
            <button type="submit" class="btn" disabled={busy}>{SYNC_UI.connectButton}</button>
          </div>
        </form>
      </div>
    {/if}
  {:else}
    <div class="state" role="status" aria-live="polite">
      <p class="who">
        <span class="muted">{SYNC_UI.connectedAs}</span>
        <strong>{snapshot.name}</strong>
        <span class="pill {tone}">{label}</span>
      </p>
      <p class="small muted">
        {snapshot.syncedAt ? SYNC_UI.lastSynced(when(snapshot.syncedAt)) : SYNC_UI.neverSynced}
        {#if snapshot.dirty && snapshot.status === 'synced'}{SYNC_UI.pending}{/if}
      </p>
      {#if snapshot.message && snapshot.status !== 'synced'}
        <p class="small reason {tone}">{snapshot.message}</p>
      {/if}
    </div>

    {#if showCode && code}
      <div class="box code-box">
        <p class="strong">{SYNC_UI.codeHeading(snapshot.name ?? '')}</p>
        <p class="code">{code}</p>
        <div class="row">
          <button type="button" class="btn" onclick={() => copy(code, 'code')}>
            {SYNC_UI.copyCode}
          </button>
          <button type="button" class="btn" onclick={() => copy(syncLink(pageUrl(), code), 'link')}>
            {SYNC_UI.copyLink}
          </button>
          {#if copied}<span class="small muted" role="status">{SYNC_UI.copied}</span>{/if}
          {#if justCreated}
            <button
              type="button"
              class="btn quiet"
              onclick={() => {
                showCode = false
                justCreated = false
              }}
            >
              {SYNC_UI.done}
            </button>
          {/if}
        </div>
        <p class="small muted">{SYNC_UI.codeHelp}</p>
        <p class="small muted">{SYNC_UI.trust}</p>
      </div>
    {/if}

    <div class="row">
      <button
        type="button"
        class="btn primary"
        disabled={busy || snapshot.status === 'syncing'}
        onclick={syncNow}
      >
        {SYNC_UI.syncNow}
      </button>
      <button
        type="button"
        class="btn"
        aria-expanded={showCode}
        onclick={() => {
          showCode = !showCode
          justCreated = false
          copied = null
        }}
      >
        {showCode ? SYNC_UI.hideCode : SYNC_UI.showCode}
      </button>
      <button type="button" class="btn" disabled={busy} onclick={disconnect}>
        {SYNC_UI.disconnect}
      </button>
      {#if !confirmDelete}
        <button type="button" class="btn quiet danger" onclick={() => (confirmDelete = true)}>
          {SYNC_UI.deleteUser}
        </button>
      {/if}
    </div>
    {#if confirmDelete}
      <div
        class="box danger-box"
        role="group"
        aria-labelledby="sync-delete"
        tabindex="-1"
        bind:this={deleteBox}
      >
        <p class="small" id="sync-delete">{SYNC_UI.deleteConfirm(snapshot.name ?? '')}</p>
        <div class="row">
          <button type="button" class="btn danger" disabled={busy} onclick={deleteUser}>
            {SYNC_UI.deleteYes}
          </button>
          <button type="button" class="btn quiet" onclick={() => (confirmDelete = false)}>
            {SYNC_UI.cancel}
          </button>
        </div>
      </div>
    {/if}
    <p class="small muted">{SYNC_UI.settingsNote}</p>
  {/if}

  {#if message}
    <p class="small message" role="status">{message}</p>
  {/if}
</section>

<style>
  .sync {
    display: grid;
    gap: var(--space-3);
  }

  h2 {
    margin: 0;
    font-weight: var(--weight-semibold);
    font-size: var(--fs-xl);
    line-height: var(--lh-xl);
    font-family: var(--font-atlas, serif);
  }

  h3 {
    margin: 0;
    font-size: var(--fs-base);
    line-height: var(--lh-base);
    font-weight: var(--weight-semibold);
  }

  p {
    margin: 0;
  }

  .muted {
    color: var(--text-muted);
  }

  .small {
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  .strong {
    font-weight: var(--weight-semibold);
  }

  .intro {
    max-width: 40rem;
  }

  .ways {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
    gap: var(--space-4) var(--space-6);
  }

  .way {
    display: grid;
    align-content: start;
    gap: var(--space-2);
    padding: var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--c-surface);
  }

  label {
    display: grid;
    gap: var(--space-1);
    color: var(--text-muted);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
  }

  input {
    min-width: 0;
    min-height: 2.25rem;
    padding: var(--space-1-5) var(--space-2);
    border: 1px solid var(--c-control);
    border-radius: var(--radius-md);
    background: var(--bg);
    color: var(--text);
    font-size: var(--fs-base);
    line-height: var(--lh-base);
  }

  input:focus {
    outline: 2px solid var(--focus-ring);
    outline-offset: 0;
  }

  .mono,
  .code {
    font-family: var(--font-code, var(--font-mono));
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  .box {
    display: grid;
    gap: var(--space-2);
    padding: var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--c-surface-sunken);
  }

  .danger-box {
    border-color: var(--problem-border);
  }

  .box:focus-visible,
  .choice:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }

  .choice {
    display: grid;
    gap: var(--space-2);
  }

  .code {
    font-size: var(--fs-2xl);
    line-height: var(--lh-2xl);
    font-weight: var(--weight-semibold);
    letter-spacing: var(--tracking-normal);
    overflow-wrap: anywhere;
    user-select: all;
  }

  .state {
    display: grid;
    gap: var(--space-1);
  }

  .who {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-1) var(--space-2);
  }

  .pill {
    padding: var(--space-0-5) var(--space-2);
    border-radius: var(--radius-full);
    background: var(--tone-bg);
    color: var(--tone-fg);
    font-size: var(--fs-xs);
    line-height: var(--lh-xs);
    font-weight: var(--weight-semibold);
  }

  .reason {
    color: var(--tone-fg);
  }

  .reason.tone-neutral {
    color: var(--text-muted);
  }

  .message {
    margin: 0;
  }

  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: var(--space-1-5) var(--space-3);
    border: 1px solid var(--paper-edge);
    border-radius: var(--radius-md);
    background: var(--paper-solid);
    color: var(--ink);
    font: inherit;
    font-weight: var(--weight-semibold);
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

  .btn.danger {
    border-color: var(--problem-border);
    color: var(--problem-text);
  }

  .btn.quiet.danger {
    border-color: transparent;
  }

  @media (max-width: 40rem) {
    .btn,
    input {
      min-height: 44px;
    }

    .code {
      font-size: var(--fs-xl);
      line-height: var(--lh-xl);
    }
  }
</style>
