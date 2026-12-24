// Regler på tvers av innføringer. Hver regel er en ren funksjon som returnerer en liste
// med problemer (tom liste = alt i orden). Kjøres av lasteren, av Vitest og i appen.
//
// Reglene kjenner ingen biokjemi: hvilke stoffer som hører sammen i par, hva som er
// irreversibelt og hva en vei skal gi netto, står i YAML-filene.
import { cellArtFor } from '../cell/build'
import { compareNet, pathwayLedger, reactionLedger } from '../derive/energy'
import { cascadeModel } from '../derive/cascade'
import { computeLayout, pathLength } from '../derive/layout'
import { citedModuleWeeks } from '../derive/moduleWeeks'
import {
  type ContentData,
  type Graph,
  hasContent,
  type Origin,
  originOf,
  parseNodeKey,
  pathwayMetabolites,
  pathwaySteps,
  placedNodeKeys,
  productsOf,
  substratesOf,
} from './graph'
import type { Problem, ProblemCode, Severity } from './problem'
import { ENTITY_KINDS, type PathwayLayout, type Review } from './schema'

/* ---------- hjelpere ---------- */

function problem(
  graph: Graph | null,
  severity: Severity,
  code: ProblemCode,
  kind: Origin['kind'],
  id: string,
  path: string | undefined,
  message: string,
): Problem {
  const origin = graph ? originOf(graph, kind, id) : undefined
  const out: Problem = { severity, code, message, entity: `${kind}:${id}` }
  if (origin) {
    out.file = origin.file
    if (origin.line !== undefined) out.line = origin.line
  }
  if (path) out.path = path
  return out
}

const KIND_NB: Record<Origin['kind'], string> = {
  source: 'kilde',
  compartment: 'kompartment',
  metabolite: 'metabolitt',
  enzyme: 'enzym',
  reaction: 'reaksjon',
  pathway: 'vei',
  histology: 'mikroskopi',
  fact: 'tilleggsfakta',
  week: 'moduluke',
  layout: 'layout',
  world: 'layout',
  cell: 'layout',
}

function formatAmount(n: number): string {
  // Norsk tallformat: ekte minustegn og desimalkomma.
  return String(Math.round(n * 1000) / 1000)
    .replace('-', '−')
    .replace('.', ',')
}

/* ---------- unike id-er ---------- */

/**
 * En id kan bare brukes én gang i hele innholdet, også på tvers av typer
 * (en reaksjon og et enzym kan ikke begge hete `pfk1`). Det gjør at en id alene
 * er nok til å finne noe på kartet. Hver vei kan ha høyst én layoutfil.
 */
export function checkUniqueIds(data: ContentData): Problem[] {
  const problems: Problem[] = []
  const entityKinds: readonly string[] = ENTITY_KINDS
  const byId = new Map<string, Origin[]>()
  const layouts = new Map<string, Origin[]>()
  for (const origin of data.origins) {
    const target =
      entityKinds.includes(origin.kind) || origin.kind === 'fact'
        ? byId
        : origin.kind === 'layout'
          ? layouts
          : null
    if (!target) continue
    const list = target.get(origin.id)
    if (list) list.push(origin)
    else target.set(origin.id, [origin])
  }
  for (const [id, origins] of byId) {
    if (origins.length < 2) continue
    const first = origins[0]
    for (const dup of origins.slice(1)) {
      const sameKind = dup.kind === first.kind
      const out: Problem = {
        severity: 'error',
        code: 'duplicate-id',
        entity: `${dup.kind}:${id}`,
        file: dup.file,
        path: 'id',
        message: sameKind
          ? `id «${id}» er brukt to ganger (første gang i ${first.file})`
          : `id «${id}» er allerede brukt av ${KIND_NB[first.kind]} i ${first.file}. Id-er må være unike på tvers av typer`,
      }
      if (dup.line !== undefined) out.line = dup.line
      problems.push(out)
    }
  }
  for (const [id, origins] of layouts) {
    for (const dup of origins.slice(1)) {
      problems.push({
        severity: 'error',
        code: 'duplicate-id',
        entity: `layout:${id}`,
        file: dup.file,
        path: 'pathway',
        message: `veien «${id}» har allerede en layout i ${origins[0].file}`,
      })
    }
  }
  return problems
}

/* ---------- referanser ---------- */

/** Hver id som nevnes må finnes, og konserverte par må peke på hverandre. */
export function checkReferences(graph: Graph): Problem[] {
  const problems: Problem[] = []

  const need = (
    target: ReadonlyMap<string, unknown>,
    targetKind: Origin['kind'],
    refId: string,
    ownerKind: Origin['kind'],
    ownerId: string,
    path: string,
  ) => {
    if (target.has(refId)) return
    problems.push(
      problem(
        graph,
        'error',
        'unknown-reference',
        ownerKind,
        ownerId,
        path,
        `ukjent ${KIND_NB[targetKind]} «${refId}»`,
      ),
    )
  }

  const reviewRefs = (review: Review, ownerKind: Origin['kind'], ownerId: string) => {
    review.sources.forEach((ref, i) => {
      need(graph.sources, 'source', ref.source, ownerKind, ownerId, `review.sources[${i}].source`)
    })
  }

  for (const c of graph.compartments.values()) {
    if (c.parent) need(graph.compartments, 'compartment', c.parent, 'compartment', c.id, 'parent')
    c.separates?.forEach((id, i) => {
      need(graph.compartments, 'compartment', id, 'compartment', c.id, `separates[${i}]`)
    })
    reviewRefs(c.review, 'compartment', c.id)
  }

  for (const h of graph.histology.values()) {
    h.compartments.forEach((id, i) => {
      need(graph.compartments, 'compartment', id, 'histology', h.id, `compartments[${i}]`)
    })
    h.metabolites.forEach((id, i) => {
      need(graph.metabolites, 'metabolite', id, 'histology', h.id, `metabolites[${i}]`)
    })
    h.pathways.forEach((id, i) => {
      need(graph.pathways, 'pathway', id, 'histology', h.id, `pathways[${i}]`)
    })
    reviewRefs(h.review, 'histology', h.id)
  }

  graph.layout.cell?.labels.forEach((label, i) => {
    if (label.opens) {
      need(graph.histology, 'histology', label.opens, 'cell', 'cell', `labels[${i}].opens`)
    }
  })

  for (const m of graph.metabolites.values()) {
    if (m.pairedWith) {
      const partner = graph.metabolites.get(m.pairedWith)
      if (!partner) {
        need(graph.metabolites, 'metabolite', m.pairedWith, 'metabolite', m.id, 'pairedWith')
      } else if (partner.pairedWith !== m.id || partner.id === m.id) {
        problems.push(
          problem(
            graph,
            'error',
            'unpaired-metabolite',
            'metabolite',
            m.id,
            'pairedWith',
            `paret er ikke gjensidig: «${m.pairedWith}» må ha pairedWith: ${m.id}`,
          ),
        )
      }
    }
    m.cannotCross.forEach((id, i) => {
      need(graph.compartments, 'compartment', id, 'metabolite', m.id, `cannotCross[${i}]`)
    })
    m.junctions.forEach((j, i) => {
      need(graph.pathways, 'pathway', j.pathway, 'metabolite', m.id, `junctions[${i}].pathway`)
    })
    reviewRefs(m.review, 'metabolite', m.id)
  }

  for (const e of graph.enzymes.values()) {
    e.subunits.forEach((s, i) => {
      s.sharedWith.forEach((id, j) => {
        need(graph.enzymes, 'enzyme', id, 'enzyme', e.id, `subunits[${i}].sharedWith[${j}]`)
      })
    })
    reviewRefs(e.review, 'enzyme', e.id)
  }

  for (const r of graph.reactions.values()) {
    if (r.enzyme) need(graph.enzymes, 'enzyme', r.enzyme, 'reaction', r.id, 'enzyme')
    need(graph.compartments, 'compartment', r.compartment, 'reaction', r.id, 'compartment')
    r.participants.forEach((p, i) => {
      need(graph.metabolites, 'metabolite', p.m, 'reaction', r.id, `participants[${i}].m`)
      if (p.at) {
        need(graph.compartments, 'compartment', p.at, 'reaction', r.id, `participants[${i}].at`)
      }
    })
    r.drivenBy.forEach((flow, i) => {
      need(graph.metabolites, 'metabolite', flow.m, 'reaction', r.id, `drivenBy[${i}].m`)
      need(graph.compartments, 'compartment', flow.from, 'reaction', r.id, `drivenBy[${i}].from`)
      need(graph.compartments, 'compartment', flow.to, 'reaction', r.id, `drivenBy[${i}].to`)
      // Det som driver reaksjonen, strømmer fra ett rom til et annet og står ikke i
      // ligningen. Står stoffet der allerede, skal tallet stå på deltakeren i stedet.
      const reason =
        flow.from === flow.to
          ? 'from og to er samme kompartment: det som driver reaksjonen, strømmer fra ett rom til et annet'
          : r.participants.some((p) => p.m === flow.m)
            ? `«${flow.m}» står allerede som deltaker i reaksjonen. drivenBy er for det som strømmer gjennom enzymet uten å stå i ligningen`
            : null
      if (reason) {
        problems.push(
          problem(graph, 'error', 'driven-by', 'reaction', r.id, `drivenBy[${i}]`, reason),
        )
      }
    })
    const enzyme = r.enzyme ? graph.enzymes.get(r.enzyme) : undefined
    r.regulation.forEach((reg, i) => {
      need(graph.metabolites, 'metabolite', reg.by, 'reaction', r.id, `regulation[${i}].by`)
      // `through` peker på en annen regulator som selv regulerer samme enzym (en kjede).
      if (
        reg.through !== undefined &&
        (reg.through === reg.by || !r.regulation.some((other) => other.by === reg.through))
      ) {
        problems.push(
          problem(
            graph,
            'error',
            'unknown-reference',
            'reaction',
            r.id,
            `regulation[${i}].through`,
            `through: «${reg.through}» må være en annen regulator med en regulering av samme enzym i listen`,
          ),
        )
      }
      if (reg.isozyme && enzyme && !enzyme.isozymes.some((iso) => iso.id === reg.isozyme)) {
        problems.push(
          problem(
            graph,
            'error',
            'unknown-reference',
            'reaction',
            r.id,
            `regulation[${i}].isozyme`,
            `enzymet «${enzyme.id}» har ingen isoform «${reg.isozyme}»`,
          ),
        )
      }
    })
    reviewRefs(r.review, 'reaction', r.id)
    r.structureChange?.review.sources.forEach((ref, i) => {
      const path = `structureChange.review.sources[${i}].source`
      need(graph.sources, 'source', ref.source, 'reaction', r.id, path)
    })
  }

  for (const p of graph.pathways.values()) {
    p.compartments.forEach((id, i) => {
      need(graph.compartments, 'compartment', id, 'pathway', p.id, `compartments[${i}]`)
    })
    if (p.per) need(graph.metabolites, 'metabolite', p.per, 'pathway', p.id, 'per')
    if (p.entryTo) need(graph.pathways, 'pathway', p.entryTo, 'pathway', p.id, 'entryTo')
    p.steps.forEach((step, i) => {
      need(graph.reactions, 'reaction', step.reaction, 'pathway', p.id, `steps[${i}].reaction`)
    })
    for (const id of Object.keys(p.net)) {
      need(graph.metabolites, 'metabolite', id, 'pathway', p.id, `net.${id}`)
    }
    reviewRefs(p.review, 'pathway', p.id)
  }

  const world = graph.layout.world
  if (world) {
    for (const id of Object.keys(world.compartments)) {
      need(graph.compartments, 'compartment', id, 'world', 'world', `compartments.${id}`)
    }
    world.zones.forEach((zone, i) => {
      need(graph.pathways, 'pathway', zone.pathway, 'world', 'world', `zones[${i}].pathway`)
      if (zone.partOf !== undefined) {
        // Et område som hører til en annen vei (eller er et ekstra område for veien selv),
        // peker på en vei som har et hovedområde: et område uten `within` og `partOf`.
        const main = world.zones.some(
          (other) =>
            other.pathway === zone.partOf &&
            other.within === undefined &&
            other.partOf === undefined,
        )
        if (!main || zone.within !== undefined) {
          problems.push(
            problem(
              graph,
              'error',
              'zone-within',
              'world',
              'world',
              `zones[${i}].partOf`,
              zone.within !== undefined
                ? 'et område har enten within eller partOf, ikke begge'
                : `partOf peker på «${zone.partOf}», som ikke har et hovedområde`,
            ),
          )
        }
      }
      if (zone.within === undefined) return
      // Et delområde ligger helt inne i området til veien det er en del av.
      const outer = world.zones.find((other) => other.pathway === zone.within)
      const [x, y, w, h] = zone.rect
      const inside =
        outer !== undefined &&
        outer !== zone &&
        x >= outer.rect[0] &&
        y >= outer.rect[1] &&
        x + w <= outer.rect[0] + outer.rect[2] &&
        y + h <= outer.rect[1] + outer.rect[3]
      if (!inside) {
        problems.push(
          problem(
            graph,
            'error',
            'zone-within',
            'world',
            'world',
            `zones[${i}].within`,
            outer === undefined || outer === zone
              ? `within peker på «${zone.within}», som ikke har et eget område`
              : `området til «${zone.pathway}» ligger ikke helt inne i området til «${zone.within}»`,
          ),
        )
      }
    })
  }

  for (const id of Object.keys(graph.layout.cell?.compartments ?? {})) {
    need(graph.compartments, 'compartment', id, 'cell', 'cell', `compartments.${id}`)
  }
  // Faktaene celletegningen viser (tegnforklaringen og målestreken) må finnes i innholdet.
  // Uten denne kontrollen ville en omdøpt id bare gitt en tekst som stille ble borte.
  const shown = graph.layout.cell?.facts
  if (shown) {
    const refs: [string, string | undefined][] = [
      ['facts.intro', shown.intro],
      ['facts.scale', shown.scale],
      ['facts.levels.near', shown.levels.near],
      ['facts.levels.atom', shown.levels.atom],
      ['facts.keys.ribosome', shown.keys.ribosome],
      ['facts.keys.pore', shown.keys.pore],
      ...shown.notes.map((id, i): [string, string] => [`facts.notes[${i}]`, id]),
      ...shown.sizes.map((id, i): [string, string] => [`facts.sizes[${i}]`, id]),
    ]
    for (const [path, id] of refs) {
      if (id !== undefined) need(graph.facts, 'fact', id, 'cell', 'cell', path)
    }
  }

  for (const fact of graph.facts.values()) {
    reviewRefs(fact.review, 'fact', fact.id)
    // «Fra forelesning» må kunne etterprøves: minst én av kildene skal være en forelesning.
    const kinds = fact.review.sources.map((ref) => graph.sources.get(ref.source)?.kind)
    if (fact.lecture && kinds.length > 0 && !kinds.includes('lecture')) {
      problems.push(
        problem(
          graph,
          'error',
          'fact-source',
          'fact',
          fact.id,
          'review.sources',
          'lecture: true, men ingen av kildene er en forelesning (kind: lecture)',
        ),
      )
    }
  }

  for (const layout of graph.layout.pathways.values()) {
    const id = layout.pathway
    need(graph.pathways, 'pathway', id, 'layout', id, 'pathway')
    if (layout.template.kind === 'membrane-row') {
      const membrane = layout.template.membrane
      need(graph.compartments, 'compartment', membrane, 'layout', id, 'template.membrane')
    }
    layout.ports.forEach((port, i) => {
      need(graph.pathways, 'pathway', port.toPathway, 'layout', id, `ports[${i}].toPathway`)
      const copies = layout.ghosts.filter((g) => g.node === port.from).length
      if (port.copy !== undefined && port.copy >= copies) {
        problems.push(
          problem(
            graph,
            'error',
            'layout-node-missing',
            'layout',
            id,
            `ports[${i}].copy`,
            `stubben fra «${port.from}» peker på kopi ${port.copy}, men veien har ${copies} kopier av stoffet`,
          ),
        )
      }
    })
  }

  return problems
}

/* ---------- retning ---------- */

/**
 * Et trinn med `dir: reverse` på en irreversibel reaksjon er en feil: veien må bruke
 * et eget omgåelsesenzym. En planlagt vei kan ikke ha trinn, og en vei med innhold
 * (`active` eller `drafted`) må ha det.
 */
export function checkReverseSteps(graph: Graph): Problem[] {
  const problems: Problem[] = []
  for (const pathway of graph.pathways.values()) {
    if (pathway.status === 'planned' && pathway.steps.length > 0) {
      problems.push(
        problem(
          graph,
          'error',
          'planned-has-steps',
          'pathway',
          pathway.id,
          'status',
          'en vei med status planned kan ikke ha trinn. Sett status: drafted når trinnene er skrevet, og active når veien også har en layoutfil',
        ),
      )
    }
    if (hasContent(pathway) && pathway.steps.length === 0) {
      problems.push(
        problem(
          graph,
          'error',
          'active-no-steps',
          'pathway',
          pathway.id,
          'status',
          `en vei med status ${pathway.status} må ha minst ett trinn. Bruk status: planned til trinnene er skrevet`,
        ),
      )
    }
    pathway.steps.forEach((step, i) => {
      const reaction = graph.reactions.get(step.reaction)
      if (!reaction || step.dir !== 'reverse' || reaction.reversible) return
      problems.push(
        problem(
          graph,
          'error',
          'reverse-irreversible',
          'pathway',
          pathway.id,
          `steps[${i}].dir`,
          `reaksjonen «${reaction.id}» er irreversibel og kan ikke kjøres baklengs`,
        ),
      )
    })
  }
  return problems
}

/* ---------- hovedstoffer ---------- */

/**
 * En reaksjon som brukes i en vei med innhold (`active` eller `drafted`) må ha minst ett
 * hovedstoff (role: main) på hver side. Uten det har kartet ingen stasjoner å tegne
 * trinnet mellom, og banearket får en tom side i ligningen.
 */
export function checkMainParticipants(graph: Graph): Problem[] {
  const problems: Problem[] = []
  const reported = new Set<string>()
  for (const pathway of graph.pathways.values()) {
    if (!hasContent(pathway)) continue
    for (const step of pathway.steps) {
      const reaction = graph.reactions.get(step.reaction)
      if (!reaction || reported.has(reaction.id)) continue
      const missing = (['in', 'out'] as const).filter(
        (side) => !reaction.participants.some((p) => p.side === side && p.role === 'main'),
      )
      if (missing.length === 0) continue
      reported.add(reaction.id)
      const sides = missing.map((side) => (side === 'in' ? 'substratsiden' : 'produktsiden'))
      problems.push(
        problem(
          graph,
          'error',
          'no-main-participant',
          'reaction',
          reaction.id,
          'participants',
          `reaksjonen brukes i veien «${pathway.id}», men har ikke noe hovedstoff (role: main) på ${sides.join(' og ')}`,
        ),
      )
    }
  }
  return problems
}

/* ---------- sammenheng ---------- */

/**
 * I en vei med innhold (`active` eller `drafted`) må minst ett hovedprodukt fra trinn n
 * være hovedsubstrat i trinn n+1, i den retningen hvert trinn kjøres.
 *
 * Sjekken følger veiens `topology` (utelatt = linear):
 *   linear    trinn for trinn, som over.
 *   cycle     som linear, og i tillegg må første trinn bruke et hovedprodukt fra siste
 *             trinn, slik at ringen er lukket.
 *   branched  ingen sjekk: rekkefølgen i listen er ikke én sammenhengende kjede.
 *   spiral    ingen sjekk: runden gjentas på et kortere substrat for hver gang.
 */
export function checkContinuity(graph: Graph): Problem[] {
  const problems: Problem[] = []
  for (const pathway of graph.pathways.values()) {
    if (!hasContent(pathway)) continue
    const topology = pathway.topology ?? 'linear'
    if (topology !== 'linear' && topology !== 'cycle') continue
    const count = pathway.steps.length
    // I en ring sammenlignes også siste trinn med første (i + 1 går rundt til 0).
    const pairs = topology === 'cycle' && count > 1 ? count : count - 1
    for (let i = 0; i < pairs; i++) {
      const next = (i + 1) % count
      const a = pathway.steps[i]
      const b = pathway.steps[next]
      const ra = graph.reactions.get(a.reaction)
      const rb = graph.reactions.get(b.reaction)
      if (!ra || !rb) continue
      const produced = new Set(productsOf(ra, a.dir, 'main').map((p) => p.m))
      const consumed = substratesOf(rb, b.dir, 'main').map((p) => p.m)
      if (consumed.some((m) => produced.has(m))) continue
      const closing = next === 0
      problems.push(
        problem(
          graph,
          'error',
          'continuity',
          'pathway',
          pathway.id,
          `steps[${next}]`,
          (closing
            ? `ringen er ikke lukket: trinn 1 («${rb.id}») bruker ikke noe hovedprodukt fra siste trinn («${ra.id}»). `
            : `trinn ${next + 1} («${rb.id}») bruker ikke noe hovedprodukt fra trinn ${i + 1} («${ra.id}»). `) +
            `Trinn ${i + 1} gir [${[...produced].join(', ')}], trinn ${next + 1} trenger [${consumed.join(', ')}]`,
        ),
      )
    }
  }
  return problems
}

/* ---------- konserverte par ---------- */

/**
 * For metabolitter med `pairedWith` må summen av paret være uendret i hver reaksjon:
 * brukes 1 av den ene, må 1 av den andre dannes. Slås av per reaksjon med
 * `skipChecks: { which: [pairs], reason: ... }`.
 */
export function checkConservedPairs(graph: Graph): Problem[] {
  const problems: Problem[] = []
  for (const reaction of graph.reactions.values()) {
    if (reaction.skipChecks?.which.includes('pairs')) continue
    const net = reactionLedger(reaction)
    const reported = new Set<string>()
    for (const p of reaction.participants) {
      const partnerId = graph.metabolites.get(p.m)?.pairedWith
      if (!partnerId || reported.has(p.m) || !graph.metabolites.has(partnerId)) continue
      reported.add(p.m)
      reported.add(partnerId)
      const own = net[p.m] ?? 0
      const partner = net[partnerId] ?? 0
      if (Math.abs(own + partner) < 1e-9) continue
      problems.push(
        problem(
          graph,
          'error',
          'conserved-pair',
          'reaction',
          reaction.id,
          'participants',
          `paret ${p.m}/${partnerId} går ikke opp: netto ${formatAmount(own)} ${p.m} og ${formatAmount(partner)} ${partnerId}`,
        ),
      )
    }
  }
  return problems
}

/* ---------- karbon ---------- */

/**
 * Karbonregnskap per reaksjon, bare når alle hovedstoffene har `carbons`.
 * Stoffer uten `carbons` og stoffer i et konservert par (ATP/ADP) telles ikke.
 * Slås av per reaksjon med `skipChecks: { which: [carbon], reason: ... }`.
 */
export function checkCarbonBalance(graph: Graph): Problem[] {
  const problems: Problem[] = []
  for (const reaction of graph.reactions.values()) {
    if (reaction.skipChecks?.which.includes('carbon') || reaction.flags.includes('process'))
      continue
    const mains = reaction.participants.filter((p) => p.role === 'main')
    if (mains.some((p) => graph.metabolites.get(p.m)?.carbons === undefined)) continue
    let carbonIn = 0
    let carbonOut = 0
    for (const p of reaction.participants) {
      const metabolite = graph.metabolites.get(p.m)
      if (!metabolite || metabolite.carbons === undefined || metabolite.pairedWith) continue
      if (p.side === 'in') carbonIn += p.n * metabolite.carbons
      else carbonOut += p.n * metabolite.carbons
    }
    if (Math.abs(carbonIn - carbonOut) < 1e-9) continue
    problems.push(
      problem(
        graph,
        'error',
        'carbon-balance',
        'reaction',
        reaction.id,
        'participants',
        `karbonregnskapet går ikke opp: ${formatAmount(carbonIn)} C inn, ${formatAmount(carbonOut)} C ut`,
      ),
    )
  }
  return problems
}

/* ---------- nettoregnskap ---------- */

/**
 * Det håndskrevne `net` må stemme med det som regnes ut fra trinnene, og hvert
 * hovedstoff som ikke går i null må stå i `net`. Et glemt `times: 2` gir da et
 * mellomprodukt som blir til overs, og testen feiler.
 */
export function checkDeclaredNet(graph: Graph): Problem[] {
  const problems: Problem[] = []
  for (const pathway of graph.pathways.values()) {
    if (!hasContent(pathway) || pathway.steps.length === 0) continue
    // Mangler en reaksjon, er summen uansett feil. Den feilen meldes av checkReferences.
    if (pathway.steps.some((s) => !graph.reactions.has(s.reaction))) continue
    const computed = pathwayLedger(graph, pathway.id)
    for (const diff of compareNet(pathway.net, computed)) {
      problems.push(
        problem(
          graph,
          'error',
          'net-mismatch',
          'pathway',
          pathway.id,
          `net.${diff.id}`,
          `net sier ${formatAmount(diff.declared)} ${diff.id}, men trinnene gir ${formatAmount(diff.computed)}`,
        ),
      )
    }
    for (const [id, amount] of Object.entries(computed)) {
      if (id in pathway.net || graph.metabolites.get(id)?.kind !== 'main') continue
      problems.push(
        problem(
          graph,
          'error',
          'net-mismatch',
          'pathway',
          pathway.id,
          'net',
          `trinnene gir netto ${formatAmount(amount)} ${id}, men stoffet står ikke i net. ` +
            `Enten mangler det i net, eller så er times feil på et trinn`,
        ),
      )
    }
  }
  return problems
}

/* ---------- layout ---------- */

function layoutProblem(
  graph: Graph,
  severity: Severity,
  code: ProblemCode,
  layout: PathwayLayout,
  path: string,
  message: string,
): Problem {
  return problem(graph, severity, code, 'layout', layout.pathway, path, message)
}

/**
 * Følger `beside` fra en node utenfor kjeden. Sant når kjeden ender på en node som har
 * en posisjon (kjedenode eller `at`), usant når den går i ring eller peker ut i løse luften.
 */
function besideResolves(layout: PathwayLayout, start: string): boolean {
  const chain = new Set(layout.chain)
  const seen = new Set<string>()
  let key: string | undefined = start
  while (key !== undefined) {
    if (seen.has(key)) return false
    seen.add(key)
    const node: PathwayLayout['nodes'][string] | undefined = layout.nodes[key]
    if (chain.has(key) || node?.at) return true
    key = node?.beside
  }
  return false
}

/**
 * Hver aktiv vei som har en layoutfil må ha en node for hvert hovedstoff, og layouten
 * kan ikke inneholde noder eller kanter veien ikke bruker.
 *
 * En aktiv vei helt uten layoutfil gir bare en advarsel: den vises da i banearket,
 * men ikke på kartet.
 *
 * En vei med status `drafted` er unntatt fra dekningsreglene: den skal ikke ha layout
 * ennå, gir ingen advarsel om manglende layoutfil og tegnes ikke på kartet. Har den
 * likevel en layoutfil, er statusen feil (`drafted-has-layout`): veien skal da være
 * `active`, og får alle reglene her.
 *
 * En node plasseres (i `chain` eller `nodes`) i nøyaktig én layout. Andre veier som
 * bruker samme stoff tegner kanten sin til den noden, eller legger inn en `ghosts`-kopi.
 */
export function checkLayoutCoverage(graph: Graph): Problem[] {
  const problems: Problem[] = []
  const layouts = [...graph.layout.pathways.values()]

  // nodenøkkel → veiene som plasserer den
  const placedBy = new Map<string, string[]>()
  for (const layout of layouts) {
    for (const key of placedNodeKeys(layout)) {
      const list = placedBy.get(key)
      if (list) list.push(layout.pathway)
      else placedBy.set(key, [layout.pathway])
    }
  }
  // metabolitt-id-er som har en plassert node et sted på kartet
  const placedMetabolites = new Set([...placedBy.keys()].map((key) => parseNodeKey(key).id))

  for (const pathway of graph.pathways.values()) {
    if (pathway.status !== 'active' || pathway.steps.length === 0) continue
    if (graph.layout.pathways.has(pathway.id)) continue
    problems.push(
      problem(
        graph,
        'warning',
        'layout-missing',
        'pathway',
        pathway.id,
        undefined,
        `veien har ingen layoutfil (layout/${pathway.id}.yaml) og vises derfor ikke på kartet`,
      ),
    )
  }

  // Trinn der kofaktorbuen kan flyttes langs sporet (arcAt) selv om enzymet ikke sitter i en
  // membran: plassen ved trinnummeret trengs til pilene fra en signalkaskade, eller til et
  // vedheng som henger på buen.
  const arcMovable = new Set<string>()
  for (const layout of layouts) {
    for (const id of layout.cascade?.steps ?? []) arcMovable.add(id)
    for (const edge of Object.values(layout.edges)) {
      if (edge.pendantOf) arcMovable.add(edge.pendantOf)
    }
  }

  for (const layout of layouts) {
    const pathway = graph.pathways.get(layout.pathway)
    if (!pathway) continue // meldt av checkReferences
    if (pathway.status === 'drafted') {
      problems.push(
        layoutProblem(
          graph,
          'error',
          'drafted-has-layout',
          layout,
          'pathway',
          `veien «${pathway.id}» har status drafted (ikke tegnet på kartet ennå), men har en layoutfil. Sett status: active på veien når den skal tegnes`,
        ),
      )
    }
    const membraneRow = layout.template.kind === 'membrane-row'
    const chain = new Set(layout.chain)
    const placed = new Set(placedNodeKeys(layout))
    const mains = new Set(pathwayMetabolites(graph, pathway.id, 'main'))
    const enzymes = new Set(
      pathwaySteps(graph, pathway.id)
        .map((s) => s.reaction.enzyme)
        .filter((id): id is string => !!id),
    )
    const stepReactions = new Set(pathway.steps.map((s) => s.reaction))
    const checkUsage = pathway.status === 'active'

    // samme nøkkel to ganger i kjeden
    layout.chain.forEach((key, i) => {
      if (layout.chain.indexOf(key) !== i) {
        problems.push(
          layoutProblem(
            graph,
            'error',
            'layout-node-duplicate',
            layout,
            `chain[${i}]`,
            `noden «${key}» står to ganger i chain`,
          ),
        )
      }
    })

    // noden er plassert av flere veier
    for (const key of placed) {
      const owners = placedBy.get(key) ?? []
      if (owners.length > 1 && owners[0] !== layout.pathway) {
        problems.push(
          layoutProblem(
            graph,
            'error',
            'layout-node-duplicate',
            layout,
            chain.has(key) ? 'chain' : `nodes.${key}`,
            `noden «${key}» er allerede plassert av veien «${owners[0]}». Bruk den noden, eller legg inn en kopi under ghosts`,
          ),
        )
      }
    }

    // hver plassert node må kunne få en posisjon
    for (const key of placed) {
      const node = layout.nodes[key]
      if (chain.has(key)) {
        if (node?.beside) {
          problems.push(
            layoutProblem(
              graph,
              'error',
              'layout-node-unplaced',
              layout,
              `nodes.${key}.beside`,
              'beside brukes bare for noder utenfor chain. Bruk offset for en kjedenode',
            ),
          )
        }
        if (layout.template.kind === 'free' && !node?.at) {
          problems.push(
            layoutProblem(
              graph,
              'error',
              'layout-node-unplaced',
              layout,
              `nodes.${key}`,
              `malen er free, så kjedenoden «${key}» må ha at: [x, y]`,
            ),
          )
        }
        continue
      }
      if (!node?.at && !node?.beside) {
        problems.push(
          layoutProblem(
            graph,
            'error',
            'layout-node-unplaced',
            layout,
            `nodes.${key}`,
            `noden «${key}» står ikke i chain og må derfor ha at: [x, y] eller beside: <node>`,
          ),
        )
      } else if (node.beside && (node.beside === key || !placed.has(node.beside))) {
        problems.push(
          layoutProblem(
            graph,
            'error',
            'unknown-reference',
            layout,
            `nodes.${key}.beside`,
            `beside peker på «${node.beside}», som ikke er en annen node i denne layouten`,
          ),
        )
      } else if (!node.at && node.beside && !besideResolves(layout, key)) {
        problems.push(
          layoutProblem(
            graph,
            'error',
            'layout-node-unplaced',
            layout,
            `nodes.${key}.beside`,
            `beside-kjeden fra «${key}» går i ring og ender aldri på en node med posisjon (i chain eller med at: [x, y])`,
          ),
        )
      }
    }

    // layout → vei: ingen noder eller kanter veien ikke bruker
    const checkNodeKey = (key: string, path: string, isChainKey: boolean) => {
      if (membraneRow && isChainKey) {
        if (checkUsage && !enzymes.has(key)) {
          problems.push(
            layoutProblem(
              graph,
              'error',
              'layout-node-unused',
              layout,
              path,
              `«${key}» er ikke enzymet til noe trinn i veien «${pathway.id}»`,
            ),
          )
        }
        return
      }
      const { id, compartment } = parseNodeKey(key)
      if (compartment && !graph.compartments.has(compartment)) {
        problems.push(
          layoutProblem(
            graph,
            'error',
            'unknown-reference',
            layout,
            path,
            `ukjent kompartment «${compartment}» i nodenøkkelen «${key}»`,
          ),
        )
      }
      if (!graph.metabolites.has(id)) {
        problems.push(
          layoutProblem(
            graph,
            'error',
            'unknown-reference',
            layout,
            path,
            `ukjent metabolitt «${id}»`,
          ),
        )
      } else if (checkUsage && !mains.has(id)) {
        problems.push(
          layoutProblem(
            graph,
            'error',
            'layout-node-unused',
            layout,
            path,
            `«${id}» er ikke hovedstoff (role: main) i noe trinn i veien «${pathway.id}»`,
          ),
        )
      }
    }

    layout.chain.forEach((key, i) => checkNodeKey(key, `chain[${i}]`, true))
    for (const key of Object.keys(layout.nodes)) {
      if (!chain.has(key)) checkNodeKey(key, `nodes.${key}`, false)
    }

    layout.ghosts.forEach((ghost, i) => {
      checkNodeKey(ghost.node, `ghosts[${i}].node`, false)
      if (!placedBy.has(ghost.node)) {
        problems.push(
          layoutProblem(
            graph,
            'error',
            'unknown-reference',
            layout,
            `ghosts[${i}].node`,
            `en ghost er en kopi av en plassert node, men «${ghost.node}» er ikke plassert i noen layout`,
          ),
        )
      }
    })

    const ghostKeys = new Set(layout.ghosts.map((g) => g.node))
    layout.ports.forEach((port, i) => {
      if (placed.has(port.from) || ghostKeys.has(port.from)) return
      problems.push(
        layoutProblem(
          graph,
          'error',
          'unknown-reference',
          layout,
          `ports[${i}].from`,
          `«${port.from}» er ikke en node i denne layouten`,
        ),
      )
    })

    for (const reactionId of Object.keys(layout.edges)) {
      if (stepReactions.has(reactionId)) continue
      problems.push(
        layoutProblem(
          graph,
          'error',
          'layout-edge-unused',
          layout,
          `edges.${reactionId}`,
          `«${reactionId}» er ikke et trinn i veien «${pathway.id}»`,
        ),
      )
    }

    // Et enzym tegnes i en membran bare når reaksjonen sitter i en (compartment er en
    // membran). arcAt flytter kofaktorbuen bort fra tegnet og gjelder bare da, eller på et
    // trinn uten enzym, der ingenting annet enn buen henger på trinnummeret.
    for (const [reactionId, edge] of Object.entries(layout.edges)) {
      const reaction = graph.reactions.get(reactionId)
      if (!reaction) continue
      const membrane = graph.compartments.get(reaction.compartment)?.kind === 'membrane'
      if (edge.protein && !membrane) {
        problems.push(
          layoutProblem(
            graph,
            'error',
            'layout-protein',
            layout,
            `edges.${reactionId}.protein`,
            `«${reactionId}» sitter i «${reaction.compartment}», som ikke er en membran. protein er for enzymer som tegnes i en membran`,
          ),
        )
      }
      if (
        edge.arcAt !== undefined &&
        !edge.protein &&
        reaction.enzyme !== null &&
        !arcMovable.has(reactionId)
      ) {
        problems.push(
          layoutProblem(
            graph,
            'error',
            'layout-protein',
            layout,
            `edges.${reactionId}.arcAt`,
            'arcAt brukes bare sammen med protein, på et trinn uten enzym, eller der plassen ved trinnummeret trengs til pilene fra en signalkaskade eller et vedheng (pendantOf). Flytt ellers trinnummeret (og buen med det) med enzymeAt',
          ),
        )
      }
    }

    // Et delt trinn (shared) er et trinn i veien som en annen vei tegner.
    layout.shared.forEach((reactionId, i) => {
      const drawnElsewhere = [...graph.pathways.values()].some(
        (other) =>
          other.id !== pathway.id &&
          other.status === 'active' &&
          other.steps.some((step) => step.reaction === reactionId) &&
          !(graph.layout.pathways.get(other.id)?.shared.includes(reactionId) ?? true),
      )
      const reason = !stepReactions.has(reactionId)
        ? `«${reactionId}» er ikke et trinn i veien «${pathway.id}»`
        : layout.edges[reactionId]
          ? `«${reactionId}» står både under shared og under edges. Et delt trinn tegnes av den andre veien`
          : !drawnElsewhere
            ? `«${reactionId}» er ikke et trinn i noen annen tegnet vei, så ingen tegner det`
            : null
      if (reason) {
        problems.push(
          layoutProblem(graph, 'error', 'layout-shared', layout, `shared[${i}]`, reason),
        )
      }
    })

    // sharedJoins er delte trinn der streken går mellom en stasjon og en av veiens kopier.
    layout.sharedJoins.forEach((reactionId, i) => {
      if (layout.shared.includes(reactionId)) return
      problems.push(
        layoutProblem(
          graph,
          'error',
          'layout-shared',
          layout,
          `sharedJoins[${i}]`,
          `«${reactionId}» står under sharedJoins, men ikke under shared`,
        ),
      )
    })

    // ghostsFrom peker på en annen vei som har en layoutfil.
    if (
      layout.ghostsFrom !== undefined &&
      (layout.ghostsFrom === layout.pathway || !graph.layout.pathways.has(layout.ghostsFrom))
    ) {
      problems.push(
        layoutProblem(
          graph,
          'error',
          'unknown-reference',
          layout,
          'ghostsFrom',
          `ghostsFrom peker på «${layout.ghostsFrom}», som ikke er en annen vei med layoutfil`,
        ),
      )
    }

    // En ledestrek (leads) fører til en plassert stasjon for et stoff veien danner.
    layout.leads.forEach((lead, i) => {
      const target = lead.carries ?? parseNodeKey(lead.to).id
      const placedSomewhere = placedBy.has(lead.to)
      const made = pathway.steps.some((step) => {
        const reaction = graph.reactions.get(step.reaction)
        const side = step.dir === 'reverse' ? 'in' : 'out'
        return reaction?.participants.some((p) => p.m === target && p.side === side) ?? false
      })
      const start = lead.from
      const startKnown =
        typeof start !== 'string' ||
        layout.shared.includes(start) ||
        layout.ghosts.some((ghost) => ghost.node === start)
      const reason = !startKnown
        ? `from: «${String(start)}» er verken en av veiens stiplede kopier (ghosts) eller et delt trinn (shared)`
        : !placedSomewhere
          ? `«${lead.to}» er ikke en plassert stasjon`
          : !made
            ? `«${target}» dannes ikke i noe trinn i veien «${pathway.id}». En ledestrek viser hvor et produkt går videre`
            : null
      if (reason) {
        problems.push(layoutProblem(graph, 'error', 'layout-lead', layout, `leads[${i}]`, reason))
      }
    })

    // En kopi som bare noen trinn bruker (`steps`), må nevne trinn i veien, eller i en vei
    // som låner veiens kopier (`ghostsFrom`).
    const borrowers = layouts
      .filter((other) => other.ghostsFrom === layout.pathway)
      .flatMap((other) => graph.pathways.get(other.pathway)?.steps.map((s) => s.reaction) ?? [])
    layout.ghosts.forEach((ghost, i) => {
      ghost.steps?.forEach((reactionId, j) => {
        if (stepReactions.has(reactionId) || borrowers.includes(reactionId)) return
        problems.push(
          layoutProblem(
            graph,
            'error',
            'unknown-reference',
            layout,
            `ghosts[${i}].steps[${j}]`,
            `«${reactionId}» er ikke et trinn i veien «${pathway.id}»`,
          ),
        )
      })
    })

    // toCopy og fromCopy er for et trinn der hovedstoffet er det samme på begge sider, og
    // veien må ha en kopi av stasjonen trinnet kan gå til eller fra.
    for (const [reactionId, edge] of Object.entries(layout.edges)) {
      if (!edge.toCopy && !edge.fromCopy) continue
      // Trinnet går enten til eller fra kopien, ikke begge deler.
      if (edge.toCopy && edge.fromCopy) {
        problems.push(
          layoutProblem(
            graph,
            'error',
            'schema',
            layout,
            `edges.${reactionId}.fromCopy`,
            `«${reactionId}» har både toCopy og fromCopy: trinnet går enten til eller fra kopien`,
          ),
        )
        continue
      }
      const field = edge.toCopy ? 'toCopy' : 'fromCopy'
      const reaction = graph.reactions.get(reactionId)
      if (!reaction) continue
      const mains = reaction.participants.filter((p) => p.role === 'main')
      const same = mains.find(
        (p) => p.side === 'in' && mains.some((q) => q.side === 'out' && q.m === p.m),
      )
      const reason = !same
        ? `${field} er for et trinn der hovedstoffet er det samme på begge sider, og «${reactionId}» har ikke det`
        : ![
              ...layout.ghosts,
              ...(layout.ghostsFrom
                ? (graph.layout.pathways.get(layout.ghostsFrom)?.ghosts ?? [])
                : []),
            ].some(
              (g) =>
                parseNodeKey(g.node).id === same.m &&
                (g.steps === undefined || g.steps.includes(reactionId)),
            )
          ? `«${reactionId}» skal gå ${edge.toCopy ? 'til' : 'fra'} en kopi av «${same.m}», men veien har ingen kopi (ghosts) trinnet kan bruke`
          : null
      if (reason) {
        problems.push(
          layoutProblem(
            graph,
            'error',
            'unknown-reference',
            layout,
            `edges.${reactionId}.${field}`,
            reason,
          ),
        )
      }
    }

    // Signalkaskaden: trinnene er trinn i veien, og hvert ledd innholdet gir, har en plass.
    if (layout.cascade) {
      const cascade = layout.cascade
      // Trinnene er tegnede trinn: i veien selv eller i en annen aktiv vei (kaskaden for
      // glykogen ender i både glykogensyntase og glykogenfosforylase).
      cascade.steps.forEach((reactionId, i) => {
        const drawnSomewhere = [...graph.pathways.values()].some(
          (other) =>
            other.status === 'active' && other.steps.some((step) => step.reaction === reactionId),
        )
        if (drawnSomewhere) return
        problems.push(
          layoutProblem(
            graph,
            'error',
            'layout-cascade',
            layout,
            `cascade.steps[${i}]`,
            `«${reactionId}» er ikke et trinn i noen tegnet vei`,
          ),
        )
      })
      const model = cascadeModel(graph, cascade.steps)
      for (const conflict of model.conflicts) {
        problems.push(layoutProblem(graph, 'error', 'layout-cascade', layout, 'cascade', conflict))
      }
      for (const id of model.nodes) {
        if (cascade.nodes[id]) continue
        problems.push(
          layoutProblem(
            graph,
            'error',
            'layout-cascade',
            layout,
            'cascade.nodes',
            `leddet «${id}» er med i kaskaden, men har ingen plass under cascade.nodes`,
          ),
        )
      }
      for (const id of Object.keys(cascade.nodes)) {
        if (model.nodes.includes(id)) continue
        problems.push(
          layoutProblem(
            graph,
            'error',
            'layout-cascade',
            layout,
            `cascade.nodes.${id}`,
            `«${id}» er ikke et ledd i kaskaden (ingen regulering av trinnene virker gjennom eller via det)`,
          ),
        )
      }
      for (const key of [...Object.keys(cascade.targets), ...Object.keys(cascade.via)]) {
        const [from, reactionId] = key.includes('>') ? key.split('>') : [undefined, key]
        const known =
          cascade.steps.includes(reactionId) &&
          (from === undefined ||
            model.targets.some((t) => t.from === from && t.reaction === reactionId))
        if (known) continue
        problems.push(
          layoutProblem(
            graph,
            'error',
            'layout-cascade',
            layout,
            `cascade.${key.includes('>') ? 'via' : 'targets'}.${key}`,
            key.includes('>')
              ? `«${key}» er ingen pil fra et ledd til et trinn i kaskaden. Skriv «ledd>reaksjon»`
              : `«${key}» er ikke et av trinnene i cascade.steps`,
          ),
        )
      }
    }

    // Et vedheng (`pendantOf`) henger på kofaktorbuen til et tegnet trinn, og hovedsubstratet
    // er et sidestoff det trinnet danner eller bruker.
    const pendantSteps = new Set<string>()
    for (const [reactionId, edge] of Object.entries(layout.edges)) {
      const hostId = edge.pendantOf
      if (hostId === undefined) continue
      pendantSteps.add(reactionId)
      const reaction = graph.reactions.get(reactionId)
      const host = graph.reactions.get(hostId)
      const hostDrawn = [...graph.pathways.values()].some(
        (other) =>
          other.status === 'active' &&
          other.steps.some((step) => step.reaction === hostId) &&
          !graph.layout.pathways.get(other.id)?.edges[hostId]?.pendantOf,
      )
      const fed =
        reaction?.participants
          .filter((p) => p.role === 'main' && p.side === 'in')
          .some((p) => host?.participants.some((q) => q.role === 'co' && q.m === p.m)) ?? false
      const reason = !host
        ? `pendantOf: «${hostId}» er ingen reaksjon`
        : !hostDrawn
          ? `pendantOf: «${edge.pendantOf}» er ikke et tegnet trinn`
          : !fed
            ? `hovedsubstratet i «${reactionId}» er ikke et sidestoff i «${edge.pendantOf}», så trinnet kan ikke henge på buen der`
            : null
      if (reason) {
        problems.push(
          layoutProblem(
            graph,
            'error',
            'layout-pendant',
            layout,
            `edges.${reactionId}.pendantOf`,
            reason,
          ),
        )
      }
    }

    // vei → layout: hvert hovedstoff har en node (her, som ghost, eller plassert av en annen vei)
    if (!checkUsage || membraneRow) continue
    const local = new Set([...placed, ...ghostKeys].map((key) => parseNodeKey(key).id))
    // Hovedstoffene i et vedheng står ved buen, ikke som stasjoner. Det gjelder også et delt
    // trinn (`shared`) som en annen vei tegner som vedheng: pyrofosfatase etter aktiveringen
    // av fettsyrene, som lipidsyntesen låner.
    const sharedPendants = new Set(
      layout.shared.filter((id) =>
        [...graph.layout.pathways.values()].some(
          (other) => other.pathway !== layout.pathway && other.edges[id]?.pendantOf !== undefined,
        ),
      ),
    )
    const drawnMains = new Set<string>()
    for (const { reaction } of pathwaySteps(graph, pathway.id)) {
      if (pendantSteps.has(reaction.id) || sharedPendants.has(reaction.id)) continue
      for (const p of reaction.participants) {
        if (p.role === 'main') drawnMains.add(p.m)
      }
    }
    for (const id of mains) {
      if (!drawnMains.has(id)) continue
      if (local.has(id) || placedMetabolites.has(id)) continue
      problems.push(
        layoutProblem(
          graph,
          'error',
          'layout-node-missing',
          layout,
          'chain',
          `hovedstoffet «${id}» har ingen node. Legg det i chain eller under nodes`,
        ),
      )
    }
  }

  return problems
}

/* ---------- utheving i strukturformlene ---------- */

/**
 * Metabolitt-id → taggene som finnes i den metabolittens strukturformel
 * (structures/<id>.yaml). Bygges av lasteren, slik at reglene her ikke leser filer selv.
 */
export type StructureTagIndex = ReadonlyMap<string, ReadonlySet<string>>

/**
 * Metabolittene der strukturformelen har opphavsnumre (`origin` på minst ett atom), altså
 * de som kan vises med heksosens karbonnumre. Bygges av lasteren sammen med taggene.
 */
export type StructureOriginIndex = ReadonlySet<string>

/**
 * `structureChange` på en reaksjon: hver metabolitt i `highlight` må være hovedstoff i
 * reaksjonen, ha en strukturformel, og hver tagg må finnes i den strukturen. Uten
 * `structures` (oppdiktet innhold i tester) sjekkes bare det første.
 *
 * Med `origins` sjekkes også `numbering: origin`: hvert hovedstoff med strukturformel må
 * ha opphavsnumre. Uten dem ville tegningen stå helt uten karbonnumre mens trinnet er valgt.
 */
export function checkStructureChanges(
  graph: Graph,
  structures?: StructureTagIndex,
  origins?: StructureOriginIndex,
): Problem[] {
  const problems: Problem[] = []
  for (const reaction of graph.reactions.values()) {
    const change = reaction.structureChange
    if (!change) continue
    const main = new Set(reaction.participants.filter((p) => p.role === 'main').map((p) => p.m))
    if (change.numbering === 'origin' && structures && origins) {
      for (const metaboliteId of main) {
        if (!structures.has(metaboliteId) || origins.has(metaboliteId)) continue
        problems.push(
          problem(
            graph,
            'error',
            'highlight-no-origin',
            'reaction',
            reaction.id,
            'structureChange.numbering',
            `numbering: origin, men strukturformelen for «${metaboliteId}» har ingen opphavsnumre (origin). Tegningen ville stått uten karbonnumre`,
          ),
        )
      }
    }
    for (const [metaboliteId, tags] of Object.entries(change.highlight)) {
      const path = `structureChange.highlight.${metaboliteId}`
      if (!main.has(metaboliteId)) {
        problems.push(
          problem(
            graph,
            'error',
            'highlight-not-participant',
            'reaction',
            reaction.id,
            path,
            `«${metaboliteId}» er ikke hovedstoff (role: main) i reaksjonen, så det finnes ingen tegning å utheve på`,
          ),
        )
        continue
      }
      if (!structures) continue
      const known = structures.get(metaboliteId)
      if (!known) {
        problems.push(
          problem(
            graph,
            'error',
            'highlight-no-structure',
            'reaction',
            reaction.id,
            path,
            `«${metaboliteId}» har ingen gyldig strukturformel (structures/${metaboliteId}.yaml)`,
          ),
        )
        continue
      }
      tags.forEach((tag, i) => {
        if (known.has(tag)) return
        problems.push(
          problem(
            graph,
            'error',
            'highlight-unknown-tag',
            'reaction',
            reaction.id,
            `${path}[${i}]`,
            `taggen «${tag}» finnes ikke i strukturformelen for «${metaboliteId}». Taggene der er: ${[...known].sort().join(', ')}`,
          ),
        )
      })
    }
  }
  return problems
}

/**
 * Metabolitt-id (eller struktur-id) → atom-id-ene i strukturformelen. Bygges av lasteren
 * sammen med taggene. Brukes der innholdet viser til enkeltatomer: `structureChange.align`,
 * `structure.atom` i en layout og `structures` på et koenzym.
 */
export type StructureAtomIndex = ReadonlyMap<string, ReadonlySet<string>>

/**
 * `structureChange.align` på en reaksjon: hver metabolitt må være hovedstoff i reaksjonen,
 * og atomet må finnes i strukturformelen. Uten `atoms` sjekkes bare det første.
 */
export function checkStructureAlign(graph: Graph, atoms?: StructureAtomIndex): Problem[] {
  const problems: Problem[] = []
  for (const reaction of graph.reactions.values()) {
    const align = reaction.structureChange?.align
    if (!align) continue
    const main = new Set(reaction.participants.filter((p) => p.role === 'main').map((p) => p.m))
    for (const [metaboliteId, atomId] of Object.entries(align)) {
      const path = `structureChange.align.${metaboliteId}`
      if (!main.has(metaboliteId)) {
        problems.push(
          problem(
            graph,
            'error',
            'align-not-participant',
            'reaction',
            reaction.id,
            path,
            `«${metaboliteId}» er ikke hovedstoff (role: main) i reaksjonen, så det finnes ingen tegning å stille opp`,
          ),
        )
        continue
      }
      if (!atoms) continue
      const known = atoms.get(metaboliteId)
      if (!known?.has(atomId)) {
        problems.push(
          problem(
            graph,
            'error',
            'align-unknown-atom',
            'reaction',
            reaction.id,
            path,
            known
              ? `atomet «${atomId}» finnes ikke i strukturformelen for «${metaboliteId}»`
              : `«${metaboliteId}» har ingen gyldig strukturformel (structures/${metaboliteId}.yaml)`,
          ),
        )
      }
    }
  }
  return problems
}

/**
 * `structures` på koenzymene til et enzym eller et delenzym: hver id må være en gyldig
 * strukturformel (structures/<id>.yaml, eller et alias i en av filene).
 */
export function checkCofactorStructures(graph: Graph, atoms?: StructureAtomIndex): Problem[] {
  if (!atoms) return []
  const problems: Problem[] = []
  for (const enzyme of graph.enzymes.values()) {
    const lists = [
      { path: 'cofactors', cofactors: enzyme.cofactors },
      ...enzyme.subunits.map((subunit, i) => ({
        path: `subunits[${i}].cofactors`,
        cofactors: subunit.cofactors,
      })),
    ]
    for (const { path, cofactors } of lists) {
      cofactors.forEach((cofactor, c) => {
        cofactor.structures.forEach((id, s) => {
          if (atoms.has(id)) return
          problems.push(
            problem(
              graph,
              'error',
              'cofactor-no-structure',
              'enzyme',
              enzyme.id,
              `${path}[${c}].structures[${s}]`,
              `«${id}» har ingen gyldig strukturformel (structures/${id}.yaml)`,
            ),
          )
        })
      })
    }
  }
  return problems
}

/**
 * `structure.atom` på en node i en layout: atomet må finnes i strukturformelen til
 * metabolitten noden står for.
 */
export function checkLayoutStructureAtoms(graph: Graph, atoms?: StructureAtomIndex): Problem[] {
  if (!atoms) return []
  const problems: Problem[] = []
  for (const layout of graph.layout.pathways.values()) {
    for (const [key, node] of Object.entries(layout.nodes)) {
      const atomId = node.structure?.atom
      if (atomId === undefined) continue
      const metaboliteId = parseNodeKey(key).id
      const known = atoms.get(metaboliteId)
      if (known?.has(atomId)) continue
      problems.push(
        layoutProblem(
          graph,
          'error',
          'layout-structure-atom',
          layout,
          `nodes.${key}.structure.atom`,
          known
            ? `atomet «${atomId}» finnes ikke i strukturformelen for «${metaboliteId}»`
            : `«${metaboliteId}» har ingen gyldig strukturformel, så tegningen kan ikke plasseres etter et atom`,
        ),
      )
    }
  }
  return problems
}

/* ---------- tegnbarhet ---------- */

/**
 * Reaksjoner i en aktiv vei med layoutfil som kartet likevel ikke får tegnet (et
 * hovedstoff mangler node). Uten denne advarselen forsvinner trinnet stille fra kartet.
 */
export function checkDrawable(graph: Graph): Problem[] {
  return computeLayout(graph).skipped.map((reactionId) =>
    problem(
      graph,
      'warning',
      'layout-edge-skipped',
      'reaction',
      reactionId,
      undefined,
      'reaksjonen tegnes ikke på kartet: minst ett av hovedstoffene har ingen plassert node',
    ),
  )
}

/* ---------- nivået «celle»: linjer, navn og landemerker (layout/world.yaml) ---------- */

/**
 * Feltene for nivået «celle»: familie og rang på hvert område (når `families` finnes),
 * etappene og landemerkene går mellom stasjoner som finnes, antydninger bare på veier som
 * ikke er tegnet, og forenklede streker som kan leses. Om navnene får plass, kontrolleres
 * i layouttesten (src/derive/far.ts).
 */
export function checkFarMap(graph: Graph): Problem[] {
  const problems: Problem[] = []
  const world = graph.layout.world
  if (!world) return problems
  const add = (path: string, message: string) =>
    problems.push(problem(graph, 'error', 'far-map', 'world', 'world', path, message))
  const placed = new Set<string>()
  for (const layout of graph.layout.pathways.values()) {
    for (const key of placedNodeKeys(layout)) placed.add(key)
  }
  const station = (key: string) => placed.has(key) || world.landmarks[key]?.at !== undefined

  if (world.families) {
    world.zones.forEach((zone, i) => {
      if (zone.family === undefined)
        add(`zones[${i}].family`, `området for «${zone.pathway}» mangler family`)
      else if (!world.families?.[zone.family])
        add(`zones[${i}].family`, `familien «${zone.family}» står ikke under families`)
      if (zone.rank === undefined)
        add(`zones[${i}].rank`, `området for «${zone.pathway}» mangler rank`)
    })
  }
  world.zones.forEach((zone, i) => {
    const pathway = graph.pathways.get(zone.pathway)
    if (zone.hint && pathway?.status === 'active') {
      add(`zones[${i}].hint`, `«${zone.pathway}» er tegnet og skal ikke ha en antydning (hint)`)
    }
    if (zone.hint?.from !== undefined && !placed.has(zone.hint.from)) {
      add(`zones[${i}].hint.from`, `finner ingen stasjon «${zone.hint.from}» på kartet`)
    }
    if (zone.name?.fit === 'ring') {
      const layout = graph.layout.pathways.get(zone.pathway)
      if (layout?.template.kind !== 'cycle') {
        add(`zones[${i}].name.fit`, `fit: ring gjelder bare en vei som er tegnet som en ring`)
      }
    }
  })
  const linkIds = new Set<string>()
  world.links.forEach((link, i) => {
    if (linkIds.has(link.id)) add(`links[${i}].id`, `etappen «${link.id}» står to ganger`)
    linkIds.add(link.id)
    if (!graph.pathways.has(link.route))
      add(`links[${i}].route`, `finner ingen vei «${link.route}»`)
    for (const end of ['from', 'to'] as const) {
      if (!station(link[end]))
        add(`links[${i}].${end}`, `finner ingen stasjon «${link[end]}» på kartet`)
    }
    if (link.d !== undefined && !parses(link.d))
      add(`links[${i}].d`, 'banen kan ikke leses (bruk M, L og C)')
  })
  for (const [key, entry] of Object.entries(world.landmarks)) {
    const { id, compartment } = parseNodeKey(key)
    if (!graph.metabolites.has(id)) add(`landmarks.${key}`, `finner ingen metabolitt «${id}»`)
    if (placed.has(key) && entry.at) {
      add(`landmarks.${key}.at`, `«${key}» er en stasjon i en vei og har plassen sin der: fjern at`)
    }
    if (!placed.has(key) && !entry.at) {
      add(`landmarks.${key}`, `«${key}» er ingen stasjon på kartet: oppgi at`)
    }
    // Blodet er ikke et kompartment i innholdet, men et bånd i landskapet (`blood`).
    const blood = compartment === 'blood' && world.blood !== undefined
    if (compartment && !blood && !graph.compartments.has(compartment)) {
      add(`landmarks.${key}`, `ukjent kompartment «${compartment}» i nøkkelen «${key}»`)
    }
  }
  const roles = Object.values(world.landmarks).map((entry) => entry.role)
  for (const role of ['start', 'goal'] as const) {
    if (roles.filter((r) => r === role).length > 1)
      add('landmarks', `mer enn ett landemerke har role: ${role}`)
  }
  for (const layout of graph.layout.pathways.values()) {
    if (layout.far !== undefined && !parses(layout.far)) {
      problems.push(
        layoutProblem(
          graph,
          'error',
          'far-map',
          layout,
          'far',
          'banen kan ikke leses (bruk M, L og C)',
        ),
      )
    }
  }
  return problems
}

function parses(d: string): boolean {
  try {
    return Number.isFinite(pathLength(d))
  } catch {
    return false
  }
}

/* ---------- celletegningen ---------- */

/**
 * layout/cell.yaml kan være gyldig etter skjemaet og likevel gi tall tegningen ikke kan
 * bygges av. Da tegner kartet rektangler i stedet, og feilen meldes her.
 */
export function checkCellArt(graph: Graph): Problem[] {
  const error = cellArtFor(graph)?.error
  if (!error) return []
  return [
    problem(
      graph,
      'error',
      'cell-art',
      'cell',
      'cell',
      undefined,
      `tegningen kunne ikke bygges, så kartet viser rektangler i stedet: ${error}`,
    ),
  ]
}

/* ---------- moduluker ---------- */

/**
 * Ukevisningen regnes ut fra `moduleWeek` på kildene, så feltet må stemme med det
 * henvisningen sier:
 *
 *   - sier `citation` (eller `short`) «moduluke N», skal `moduleWeek` være N (feil ellers,
 *     også når feltet mangler eller teksten nevner to forskjellige uker)
 *   - en forelesning som verken har feltet eller nevner en moduluke, gir en advarsel:
 *     innholdet som viser til den, havner da ikke i noen uke
 *
 * `marks` i content/module-weeks.yaml må peke på kompartmenter som finnes.
 */
export function checkModuleWeeks(graph: Graph): Problem[] {
  const problems: Problem[] = []
  for (const source of graph.sources.values()) {
    const cited = citedModuleWeeks(`${source.citation} ${source.short ?? ''}`)
    if (cited.length > 1) {
      problems.push(
        problem(
          graph,
          'error',
          'source-module-week',
          'source',
          source.id,
          'citation',
          `henvisningen nevner flere moduluker (${cited.join(' og ')}). En kilde hører til én moduluke`,
        ),
      )
    } else if (cited.length === 1 && source.moduleWeek !== cited[0]) {
      problems.push(
        problem(
          graph,
          'error',
          'source-module-week',
          'source',
          source.id,
          'moduleWeek',
          source.moduleWeek === undefined
            ? `henvisningen sier «moduluke ${cited[0]}», men moduleWeek mangler. Legg til moduleWeek: ${cited[0]}`
            : `moduleWeek er ${source.moduleWeek}, men henvisningen sier «moduluke ${cited[0]}»`,
        ),
      )
    } else if (cited.length === 0 && source.kind === 'lecture' && source.moduleWeek === undefined) {
      problems.push(
        problem(
          graph,
          'warning',
          'source-no-module-week',
          'source',
          source.id,
          'moduleWeek',
          'forelesningen har ingen moduluke (moduleWeek). Det som viser til den, kommer ikke med i ukevisningen',
        ),
      )
    }
  }
  for (const entry of graph.moduleWeeks.values()) {
    entry.marks?.compartments.forEach((id, i) => {
      if (graph.compartments.has(id)) return
      problems.push(
        problem(
          graph,
          'error',
          'unknown-reference',
          'week',
          String(entry.week),
          `marks.compartments[${i}]`,
          `ukjent kompartment «${id}»`,
        ),
      )
    })
    entry.review.sources.forEach((ref, i) => {
      if (graph.sources.has(ref.source)) return
      problems.push(
        problem(
          graph,
          'error',
          'unknown-reference',
          'week',
          String(entry.week),
          `review.sources[${i}].source`,
          `ukjent kilde «${ref.source}»`,
        ),
      )
    })
  }
  return problems
}

/** Hver moduluke kan bare stå én gang i content/module-weeks.yaml. */
export function checkUniqueModuleWeeks(data: ContentData): Problem[] {
  const problems: Problem[] = []
  const first = new Map<string, Origin>()
  for (const origin of data.origins) {
    if (origin.kind !== 'week') continue
    const seen = first.get(origin.id)
    if (!seen) {
      first.set(origin.id, origin)
      continue
    }
    const out: Problem = {
      severity: 'error',
      code: 'module-week-duplicate',
      entity: `week:${origin.id}`,
      file: origin.file,
      path: 'week',
      message: `moduluke ${origin.id} står to ganger (første gang på linje ${seen.line ?? '?'})`,
    }
    if (origin.line !== undefined) out.line = origin.line
    problems.push(out)
  }
  return problems
}

/* ---------- samlet ---------- */

/**
 * Alle reglene som bare trenger grafen. Med `structures` sjekkes også at taggene i
 * `structureChange` finnes i strukturformlene, og med `origins` at `numbering: origin`
 * bare brukes der tegningene har opphavsnumre. Med `atoms` sjekkes atom-id-ene i
 * `structureChange.align` og i layoutene, og `structures` på koenzymene.
 */
export function validateGraph(
  graph: Graph,
  structures?: StructureTagIndex,
  origins?: StructureOriginIndex,
  atoms?: StructureAtomIndex,
): Problem[] {
  const problems = [
    ...checkReferences(graph),
    ...checkReverseSteps(graph),
    ...checkMainParticipants(graph),
    ...checkContinuity(graph),
    ...checkConservedPairs(graph),
    ...checkCarbonBalance(graph),
    ...checkDeclaredNet(graph),
    ...checkStructureChanges(graph, structures, origins),
    ...checkStructureAlign(graph, atoms),
    ...checkCofactorStructures(graph, atoms),
    ...checkLayoutStructureAtoms(graph, atoms),
    ...checkLayoutCoverage(graph),
    ...checkCellArt(graph),
    ...checkModuleWeeks(graph),
    ...checkFarMap(graph),
  ]
  // Sikkerhetsnett: finnes det allerede feil, forklarer de som regel hvorfor noe ikke tegnes.
  // Advarselen er for tilfellet der alt annet er i orden og et trinn likevel mangler på kartet.
  if (!problems.some((p) => p.severity === 'error')) problems.push(...checkDrawable(graph))
  return problems
}

/** Alle reglene. `data` trengs for å se duplikate id-er, som grafen ikke kan holde på. */
export function validateAll(
  data: ContentData,
  graph: Graph,
  structures?: StructureTagIndex,
  origins?: StructureOriginIndex,
  atoms?: StructureAtomIndex,
): Problem[] {
  return [
    ...checkUniqueIds(data),
    ...checkUniqueModuleWeeks(data),
    ...validateGraph(graph, structures, origins, atoms),
  ]
}
