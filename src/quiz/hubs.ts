// «Knutepunkter»: hvilke veier fører inn til og ut fra et stoff. Oppgavene lages bare av
// det innholdet sier: trinnene i veiene (content/pathways) og forgreningene (`junctions`)
// på metabolitten. Koden kjenner ingen biokjemi.
//
// Én oppgave = ett stoff med `hub: true`. Fasiten er en liste av innganger og utganger:
//
//   out     et trinn i en vei bruker stoffet
//   in      et trinn i en vei danner stoffet
//   branch  en forgrening (`junctions`) til en vei som ikke allerede er dekket av et trinn,
//           typisk en vei som bare er planlagt. Retningen står i notatet.
//
// Et trinn teller når stoffet er hovedstoff i det. Det teller også når stoffet er
// sidesubstrat (`role: co`) og blir til et annet hovedstoff (`kind: main`) på den andre
// siden: α-ketoglutarat som tar imot aminogruppen og blir til glutamat i en transaminering.
// Et sidesubstrat som bare blir til en bærer (acetyl-CoA → koenzym A), teller ikke.
//
// Tre ting slås sammen, så én vei er ett svar:
//
//  - To reaksjoner med samme enzym mellom de samme stoffene.
//  - Alle trinnene der stoffet er sidesubstrat og blir til det samme stoffet (de tre
//    transamineringene er én utgang «til glutamat»).
//  - Innganger, eller utganger, som hører til nøyaktig de samme veiene (acetyl-CoA til
//    fettsyresyntesen som malonyl-CoA og som startenhet).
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

/** Ett trinn bak en inngang eller utgang: hvilket enzym, i hvilken vei. */
export interface HubStep {
  enzyme?: Enzyme
  pathway: Pathway
}

export interface HubEntry {
  /**
   * `in:<reaksjon>`, `out:<reaksjon>`, `in:co:<stoff>`, `out:co:<stoff>` eller
   * `branch:<vei>`. Brukes bare til avkrysningen mens oppgaven står fremme.
   */
  key: string
  direction: HubDirection
  /** Reaksjonen (ikke for forgreninger). Den første når flere trinn er slått sammen. */
  reaction?: Reaction
  /** Det første enzymet. Alle står i `enzymes`. */
  enzyme?: Enzyme
  /** Enzymene bak inngangen eller utgangen, uten duplikater. */
  enzymes: Enzyme[]
  /** Stoffene på den andre siden av trinnet: dit det går, eller der det kommer fra. */
  others: Metabolite[]
  /**
   * `others` trinn for trinn. Mer enn én gruppe når flere trinn er slått sammen: da er
   * gruppene alternativer («serin eller treonin»), ikke stoffer i samme reaksjon.
   */
  alternatives: Metabolite[][]
  /** Veiene som bruker trinnet i denne retningen, eller veien forgreningen peker på. */
  pathways: Pathway[]
  /** Hvert trinn med enzym og vei, til å skrive enzymene som hører til pensum. */
  steps: HubStep[]
  /** Sant når stoffet er sidesubstrat (`role: co`) i trinnene, ikke hovedstoff. */
  side: boolean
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

function addUnique<T>(list: T[], items: readonly T[]): void {
  for (const item of items) if (!list.includes(item)) list.push(item)
}

/** Legger `from` inn i `into`: samme inngang eller utgang, flere trinn. */
function absorb(into: HubEntry, from: HubEntry): void {
  addUnique(into.enzymes, from.enzymes)
  addUnique(into.others, from.others)
  addUnique(into.pathways, from.pathways)
  into.steps.push(...from.steps)
  const known = new Set(into.alternatives.map(groupKey))
  for (const group of from.alternatives) {
    if (!known.has(groupKey(group))) into.alternatives.push(group)
  }
}

function groupKey(group: readonly Metabolite[]): string {
  return group
    .map((metabolite) => metabolite.id)
    .sort()
    .join('+')
}

/** Oppgaven for ett stoff, eller null når innholdet har for få innganger og utganger. */
export function hubItemFor(graph: Graph, index: AreaIndex, metabolite: Metabolite): HubItem | null {
  // Nøkkelen er det som gjør to trinn til samme inngang eller utgang: retning, enzym og
  // stoffene på den andre siden. For et sidesubstrat bare retning og stoffene.
  const byKey = new Map<string, HubEntry>()

  for (const pathway of graph.pathways.values()) {
    if (!hasContent(pathway)) continue
    for (const step of pathway.steps) {
      const reaction = graph.reactions.get(step.reaction)
      if (!reaction) continue
      const enzyme = reaction.enzyme ? graph.enzymes.get(reaction.enzyme) : undefined
      for (const role of ['main', 'co'] as const) {
        const substrates = substratesOf(reaction, step.dir, role).map((p) => p.m)
        const products = productsOf(reaction, step.dir, role).map((p) => p.m)
        const consumed = substrates.includes(metabolite.id)
        const produced = products.includes(metabolite.id)
        // Stoffet på begge sider er transport over en membran, ikke en vei inn eller ut.
        if (consumed === produced) continue
        const direction: HubDirection = consumed ? 'out' : 'in'
        const side = role === 'co'
        let others = metabolitesOf(graph, consumed ? products : substrates, metabolite.id)
        // Et sidesubstrat teller bare når det blir til (eller kommer fra) et hovedstoff.
        if (side) others = others.filter((other) => other.kind === 'main')
        if (side && others.length === 0) continue
        const merge = side
          ? `${direction}|co|${groupKey(others)}`
          : enzyme
            ? `${direction}|${enzyme.id}|${groupKey(others)}`
            : `${direction}:${reaction.id}`
        const found: HubEntry = {
          key: side ? `${direction}:co:${groupKey(others)}` : `${direction}:${reaction.id}`,
          direction,
          reaction,
          enzymes: enzyme ? [enzyme] : [],
          others,
          alternatives: [[...others]],
          pathways: [pathway],
          steps: [{ pathway, ...(enzyme ? { enzyme } : {}) }],
          side,
          counts: true,
          ...(enzyme ? { enzyme } : {}),
        }
        const first = byKey.get(merge)
        if (first) absorb(first, found)
        else byKey.set(merge, found)
      }
    }
  }

  // Innganger, eller utganger, som hører til nøyaktig de samme veiene, er ett svar.
  const byWays = new Map<string, HubEntry>()
  for (const entry of byKey.values()) {
    const ways = entry.pathways
      .map((pathway) => pathway.id)
      .sort()
      .join(',')
    const key = `${entry.direction}|${ways}`
    const first = byWays.get(key)
    if (first) absorb(first, entry)
    else byWays.set(key, entry)
  }

  const covered = new Set<string>()
  for (const entry of byWays.values()) for (const pathway of entry.pathways) covered.add(pathway.id)

  const entries = [...byWays.values()]
  const branches = new Set<string>()
  for (const junction of metabolite.junctions) {
    if (covered.has(junction.pathway) || branches.has(junction.pathway)) continue
    const pathway = graph.pathways.get(junction.pathway)
    if (!pathway) continue
    branches.add(junction.pathway)
    entries.push({
      key: `branch:${junction.pathway}`,
      direction: 'branch',
      enzymes: [],
      others: [],
      alternatives: [],
      pathways: [pathway],
      steps: [],
      side: false,
      note: junction.note,
      counts: hasContent(pathway),
    })
  }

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

/** Så mange tellende innganger og utganger må være igjen i pensum for at oppgaven stilles. */
export const MIN_SCORED_HUB_ENTRIES = 2

/**
 * Sant når knutepunktoppgaven kan stilles med pensum til og med `uptoWeek`: nok innganger og
 * utganger igjen, og nok av dem tellende. Uken til selve knutepunktet sjekkes ikke her.
 */
export function hubPosableUpTo(item: HubItem, uptoWeek: number | null): boolean {
  const left = hubEntriesUpTo(item, uptoWeek)
  return left.length >= MIN_HUB_ENTRIES && scoredHubEntries(left).length >= MIN_SCORED_HUB_ENTRIES
}

/** Sant når veien er med i pensum «til og med `uptoWeek`». En vei uten område er alltid med. */
function pathwayInPensum(index: AreaIndex, pathway: Pathway, uptoWeek: number | null): boolean {
  const week = index.weekOfPathway.get(pathway.id)
  return week === undefined || inPensum(week, uptoWeek)
}

/**
 * Veiene en inngang eller utgang hører til, skrevet slik man ville sagt det på eksamen:
 * hovedveien i hvert område, og hvor mange beslektede veier i samme område som bruker det
 * samme trinnet. «glukoneogenesen (og 4 beslektede veier) og glykogenolysen i lever», ikke
 * alle variantene ramset opp. Hovedveien er den som står først i områdets liste.
 *
 * Med pensum «til og med moduluke `uptoWeek`» nevnes bare veiene som er i pensum, så en
 * fasit for moduluke 13 ikke ramser opp veier fra moduluke 15.
 */
export function hubPathwaysText(
  entry: HubEntry,
  index: AreaIndex,
  uptoWeek: number | null = null,
): string {
  const groups = new Map<string, Pathway[]>()
  for (const pathway of entry.pathways) {
    if (!pathwayInPensum(index, pathway, uptoWeek)) continue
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

/**
 * Enzymene bak en inngang eller utgang: «alaninaminotransferase eller mitokondriell
 * aspartataminotransferase». Med pensumfilter bare enzymene fra veiene som er i pensum.
 * Tom tekst for en forgrening og for et trinn uten enzym.
 */
export function hubEnzymesText(
  entry: HubEntry,
  index: AreaIndex,
  uptoWeek: number | null = null,
): string {
  const names: string[] = []
  for (const step of entry.steps) {
    if (!step.enzyme || !pathwayInPensum(index, step.pathway, uptoWeek)) continue
    if (!names.includes(step.enzyme.name.nb)) names.push(step.enzyme.name.nb)
  }
  return joinList(names, 'eller')
}

/**
 * Stoffene på den andre siden: «acetyl-CoA + oksaloacetat» for to stoffer i samme trinn,
 * «serin eller treonin» når flere trinn er slått sammen.
 */
export function hubOthersText(entry: HubEntry): string {
  return entry.alternatives
    .map((group) => group.map((other) => other.name.nb).join(' + '))
    .join(' eller ')
}
