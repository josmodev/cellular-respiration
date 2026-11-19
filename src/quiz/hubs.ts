// «Knutepunkter»: hvilke veier fører inn til og ut fra et stoff. Oppgavene lages bare av
// det innholdet sier: trinnene i veiene (content/pathways) og forgreningene (`junctions`)
// på metabolitten. Koden kjenner ingen biokjemi.
//
// Én oppgave = ett stoff med `hub: true`. Fasiten er en liste av innganger og utganger:
//
//   out     et trinn i en vei bruker stoffet som hovedsubstrat
//   in      et trinn i en vei danner stoffet som hovedprodukt
//   branch  en forgrening (`junctions`) til en vei som ikke allerede er dekket av et trinn,
//           typisk en vei som bare er planlagt. Retningen står i notatet.
//
// En forgrening til en vei som bare er planlagt, vises til orientering, men teller ikke i
// poengene (`counts: false`): stoffet er ikke lagt inn, og kan ikke kreves.
//
// Samme reaksjon kan stå to ganger, én gang i hver retning, når ulike veier kjører den
// hver sin vei (laktatdehydrogenase i anaerob glykolyse og i glukoneogenese fra laktat).
import { type Graph, hasContent, productsOf, substratesOf } from '../model/graph'
import type { Enzyme, Metabolite, Pathway, Reaction } from '../model/schema'
import { type AreaIndex, inPensum } from './areas'
import { joinList } from './text'

export type HubDirection = 'in' | 'out' | 'branch'

export interface HubEntry {
  /** Nøkkelen avkrysningen lagres på: `in:<reaksjon>`, `out:<reaksjon>` eller `branch:<vei>`. */
  key: string
  direction: HubDirection
  /** Reaksjonen (ikke for forgreninger). */
  reaction?: Reaction
  enzyme?: Enzyme
  /** Hovedstoffene på den andre siden av trinnet: dit det går, eller der det kommer fra. */
  others: Metabolite[]
  /** Veiene som bruker trinnet i denne retningen, eller veien forgreningen peker på. */
  pathways: Pathway[]
  /** Notatet på forgreningen. */
  note?: string
  /**
   * Tidligste moduluke blant veiene, regnet ut fra kildene (src/derive/moduleWeeks.ts).
   * Mangler når ingen av veiene står i et område.
   */
  week?: number
  /** Usant for en forgrening til en vei som bare er planlagt: vises, men teller ikke. */
  counts: boolean
}

export interface HubItem {
  /** `hub:<metabolitt>` */
  key: string
  metabolite: Metabolite
  entries: HubEntry[]
  /** Områdene inngangene og utgangene hører til. */
  areaIds: string[]
  /** Alle veiene med innhold som er med i fasiten. */
  pathwayIds: string[]
  /** Tidligste moduluke blant inngangene og utgangene. */
  week: number
}

/** Færre innganger og utganger enn dette gir ingen oppgave. */
export const MIN_HUB_ENTRIES = 3

const DIRECTION_ORDER: Record<HubDirection, number> = { in: 0, out: 1, branch: 2 }

function metabolitesOf(graph: Graph, ids: readonly string[], except: string): Metabolite[] {
  const out: Metabolite[] = []
  for (const id of ids) {
    if (id === except) continue
    const metabolite = graph.metabolites.get(id)
    if (metabolite && !out.includes(metabolite)) out.push(metabolite)
  }
  return out
}

/** Oppgaven for ett stoff, eller null når innholdet har for få innganger og utganger. */
export function hubItemFor(graph: Graph, index: AreaIndex, metabolite: Metabolite): HubItem | null {
  const byKey = new Map<string, HubEntry>()

  for (const pathway of graph.pathways.values()) {
    if (!hasContent(pathway)) continue
    for (const step of pathway.steps) {
      const reaction = graph.reactions.get(step.reaction)
      if (!reaction) continue
      const substrates = substratesOf(reaction, step.dir, 'main').map((p) => p.m)
      const products = productsOf(reaction, step.dir, 'main').map((p) => p.m)
      const consumed = substrates.includes(metabolite.id)
      const produced = products.includes(metabolite.id)
      // Stoffet på begge sider er transport over en membran, ikke en vei inn eller ut.
      if (consumed === produced) continue
      const direction: HubDirection = consumed ? 'out' : 'in'
      const key = `${direction}:${reaction.id}`
      let entry = byKey.get(key)
      if (!entry) {
        const enzyme = reaction.enzyme ? graph.enzymes.get(reaction.enzyme) : undefined
        entry = {
          key,
          direction,
          reaction,
          others: metabolitesOf(graph, consumed ? products : substrates, metabolite.id),
          pathways: [],
          counts: true,
          ...(enzyme ? { enzyme } : {}),
        }
        byKey.set(key, entry)
      }
      if (!entry.pathways.includes(pathway)) entry.pathways.push(pathway)
    }
  }

  const covered = new Set<string>()
  for (const entry of byKey.values()) for (const pathway of entry.pathways) covered.add(pathway.id)

  for (const junction of metabolite.junctions) {
    if (covered.has(junction.pathway)) continue
    const pathway = graph.pathways.get(junction.pathway)
    const key = `branch:${junction.pathway}`
    if (!pathway || byKey.has(key)) continue
    byKey.set(key, {
      key,
      direction: 'branch',
      others: [],
      pathways: [pathway],
      note: junction.note,
      counts: hasContent(pathway),
    })
  }

  // To reaksjoner med samme enzym mellom de samme stoffene (siste runde i β-oksidasjonen,
  // PEP-karboksykinase i cytosol og i matriks) er én inngang eller utgang, ikke to.
  const merged = new Map<string, HubEntry>()
  for (const entry of byKey.values()) {
    const others = entry.others
      .map((other) => other.id)
      .sort()
      .join('+')
    const key =
      entry.direction === 'branch' || !entry.enzyme
        ? entry.key
        : `${entry.direction}|${entry.enzyme.id}|${others}`
    const first = merged.get(key)
    if (!first) {
      merged.set(key, entry)
      continue
    }
    for (const pathway of entry.pathways) {
      if (!first.pathways.includes(pathway)) first.pathways.push(pathway)
    }
  }

  const entries = [...merged.values()]
  for (const entry of entries) {
    const weeks = entry.pathways
      .map((pathway) => index.weekOfPathway.get(pathway.id))
      .filter((week): week is number => week !== undefined)
    if (weeks.length > 0) entry.week = Math.min(...weeks)
  }
  entries.sort(
    (a, b) =>
      DIRECTION_ORDER[a.direction] - DIRECTION_ORDER[b.direction] || a.key.localeCompare(b.key),
  )

  const areaIds = new Set<string>()
  const pathwayIds = new Set<string>()
  for (const entry of entries) {
    if (entry.direction === 'branch') continue
    for (const pathway of entry.pathways) {
      pathwayIds.add(pathway.id)
      const area = index.ofPathway.get(pathway.id)
      if (area) areaIds.add(area.id)
    }
  }
  const weeks = entries.map((entry) => entry.week).filter((week) => week !== undefined)
  // Uten et eneste trinn i et område kan oppgaven ikke plasseres i pensum.
  if (entries.length < MIN_HUB_ENTRIES || weeks.length === 0) return null

  return {
    key: `hub:${metabolite.id}`,
    metabolite,
    entries,
    areaIds: index.areas.map((area) => area.id).filter((id) => areaIds.has(id)),
    pathwayIds: [...pathwayIds],
    week: Math.min(...weeks),
  }
}

/** Alle knutepunktoppgavene, i den rekkefølgen stoffene står i innholdet. */
export function generateHubItems(graph: Graph, index: AreaIndex): HubItem[] {
  const items: HubItem[] = []
  for (const metabolite of graph.metabolites.values()) {
    if (!metabolite.hub) continue
    const item = hubItemFor(graph, index, metabolite)
    if (item) items.push(item)
  }
  return items
}

/**
 * Inngangene og utgangene som hører til pensum til og med `uptoWeek`. Forgreninger til
 * veier uten område (planlagte veier) følger med uansett: de er bare et navn og et notat.
 */
export function hubEntriesUpTo(item: HubItem, uptoWeek: number | null): HubEntry[] {
  if (uptoWeek === null) return item.entries
  return item.entries.filter((entry) => entry.week === undefined || inPensum(entry.week, uptoWeek))
}

/** Inngangene og utgangene som teller i poengene. */
export function scoredHubEntries(entries: readonly HubEntry[]): HubEntry[] {
  return entries.filter((entry) => entry.counts)
}

/**
 * Veiene en inngang eller utgang hører til, skrevet slik man ville sagt det på eksamen:
 * hovedveien i hvert område, og hvor mange beslektede veier i samme område som bruker det
 * samme trinnet. «glukoneogenesen (og 4 beslektede veier) og glykogenolysen i lever», ikke
 * alle variantene ramset opp. Hovedveien er den som står først i områdets liste.
 */
export function hubPathwaysText(entry: HubEntry, index: AreaIndex): string {
  const groups = new Map<string, Pathway[]>()
  for (const pathway of entry.pathways) {
    const key = index.ofPathway.get(pathway.id)?.id ?? `-${pathway.id}`
    groups.set(key, [...(groups.get(key) ?? []), pathway])
  }
  const order = (key: string): number => {
    const at = index.areas.findIndex((area) => area.id === key)
    return at < 0 ? index.areas.length : at
  }
  const parts = [...groups.entries()]
    .sort((a, b) => order(a[0]) - order(b[0]))
    .map(([key, pathways]) => {
      const listed = index.byId.get(key)?.pathways ?? []
      const rank = (pathway: Pathway): number => {
        const at = listed.indexOf(pathway.id)
        return at < 0 ? listed.length : at
      }
      const [first, ...rest] = [...pathways].sort((a, b) => rank(a) - rank(b))
      if (rest.length === 0) return first.name.nb
      const more = rest.length === 1 ? '1 beslektet vei' : `${rest.length} beslektede veier`
      return `${first.name.nb} (og ${more})`
    })
  return joinList(parts)
}
