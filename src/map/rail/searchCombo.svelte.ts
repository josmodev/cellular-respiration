// Tilstanden i panelet «Søk» (SearchPanel.svelte), skilt fra markeringen så atferden kan
// testes uten nettleser (tests/search-panel.svelte.test.ts):
//
//   markering   når trefflisten endres (en ny spørring), er første rad markert, så det er
//               tydelig hva Enter velger. Pil ned går til neste rad, pil opp til forrige,
//               begge rundt.
//   tastene     Enter velger den markerte raden, Esc lukker. Under en IME-sammensetning
//               (event.isComposing) hører tastene til sammensetningen: ingenting skjer.
//   status      «N treff», «Viser 12 av N. Skriv mer for å snevre inn.» når listen er
//               kuttet, «Ingen treff på kartet.», og ingenting når spørringen er tom etter
//               normaliseringen (bare mellomrom, «-» eller «+»).
import { normalize, type SearchEntry, type SearchHit, searchWithTotal } from '../../derive/search'
import { RAIL_UI } from './text'

/** Det panelet skal gjøre etter en tast. */
export type SearchKeyResult =
  { kind: 'move'; to: number } | { kind: 'pick'; hit: SearchHit } | { kind: 'close' } | null

/** Det panelet trenger av en tastaturhendelse. */
export interface SearchKey {
  key: string
  isComposing?: boolean
  /** 229: noen nettlesere (Safari) melder sammensetningen bare slik. */
  keyCode?: number
}

/** Teksten i statuslinjen under treffene (se reglene øverst). */
export function searchStatus(query: string, shown: number, total: number): string {
  if (normalize(query) === '') return ''
  if (total === 0) return RAIL_UI.searchNone
  if (shown < total) return RAIL_UI.searchMore(shown, total)
  return RAIL_UI.searchCount(total)
}

export class SearchCombo {
  readonly #index: () => readonly SearchEntry[]

  query = $state('')
  /** Den markerte raden, eller -1 uten treff. */
  active = $state(-1)

  readonly result = $derived.by(() => searchWithTotal(this.#index(), this.query))

  constructor(index: () => readonly SearchEntry[]) {
    this.#index = index
  }

  get hits(): readonly SearchHit[] {
    return this.result.hits
  }

  get status(): string {
    return searchStatus(this.query, this.result.hits.length, this.result.total)
  }

  /** Ny spørring: første rad markeres (eller ingen, uten treff). */
  setQuery(query: string): void {
    this.query = query
    this.active = this.hits.length > 0 ? 0 : -1
  }

  /** Raden pekeren står over. */
  point(row: number): void {
    if (row >= 0 && row < this.hits.length) this.active = row
  }

  /** En tast i feltet. Null: tasten er ikke panelets (standardhandlingen skal skje). */
  key(event: SearchKey): SearchKeyResult {
    if (event.isComposing || event.keyCode === 229) return null
    const count = this.hits.length
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        if (count === 0) return null
        const step = event.key === 'ArrowDown' ? 1 : -1
        const from = this.active < 0 ? (step > 0 ? -1 : 0) : this.active
        this.active = (from + step + count) % count
        return { kind: 'move', to: this.active }
      }
      case 'Enter': {
        const hit = this.hits[this.active] ?? this.hits[0]
        return hit ? { kind: 'pick', hit } : null
      }
      case 'Escape':
        return { kind: 'close' }
      default:
        return null
    }
  }
}
