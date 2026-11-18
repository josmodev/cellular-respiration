// Skjema v1 for innhold (content/) og layout (layout/).
//
// Dette er den eneste kilden til typene: bruk z.infer, skriv aldri et parallelt interface.
// Alle objekter er z.strictObject, slik at en skrivefeil i en YAML-nøkkel gir feil
// i stedet for å bli stille ignorert.
//
// v1 dekker kilde, kompartment, metabolitt, enzym, reaksjon, vei og layout.
// Klinikk, ruter, signaler, tilstander og vev kommer i senere milepæler.
import { z } from 'zod'

/* ---------- grunntyper ---------- */

const ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/

/** Engelsk kebab-case ASCII, f.eks. `fructose-6-phosphate`, `pfk1`, `1-3-bisphosphoglycerate`. */
export const Id = z
  .string()
  .regex(ID_PATTERN, 'id må være kebab-case ASCII (a–z, 0–9 og bindestrek), f.eks. "pfk1"')

/** Norsk bokmål i ren tekst. Engelske fagtermer skrives i parentes i teksten. */
const Nb = z.string().min(1)

/** Vises som «nb (en, abbr)», f.eks. «fosfofruktokinase-1 (phosphofructokinase-1, PFK-1)». */
export const Name = z.strictObject({
  nb: z.string().min(1),
  en: z.string().min(1),
  abbr: z.string().min(1).optional(),
  /** Synonymer som godtas i søk og skriv-inn-quiz. */
  aliases: z.array(z.string().min(1)).default([]),
})

/** Sant for en ÅÅÅÅ-MM-DD-streng som er en virkelig dato (ikke 2026-02-30). */
function isRealDate(value: string): boolean {
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  )
}

export const SourceRef = z.strictObject({
  source: Id,
  /** Sted i kilden: «s. 16», «kap. 8». Aldri gjett et sidetall. */
  loc: z.string().min(1).optional(),
})

/**
 * Kontrollstatus. Bare studenten setter `checked`, aldri AI-assistenten.
 * `checked` krever minst én kilde og datoen kontrollen ble gjort.
 */
export const Review = z
  .strictObject({
    status: z.enum(['draft', 'checked']),
    sources: z.array(SourceRef).default([]),
    checkedOn: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'dato skrives som ÅÅÅÅ-MM-DD')
      .refine(isRealDate, 'datoen finnes ikke i kalenderen')
      .optional(),
    note: Nb.optional(),
  })
  .refine((r) => r.status === 'draft' || (r.sources.length > 0 && !!r.checkedOn), {
    message: "status 'checked' krever minst én kilde (sources) og dato (checkedOn)",
  })

/** Mangler `review` i YAML, regnes innføringen som utkast uten kilder. */
const ReviewOrDraft = Review.default({ status: 'draft', sources: [] })

export const Source = z.strictObject({
  id: Id,
  kind: z.enum(['textbook', 'lecture', 'article', 'guideline', 'database']),
  /** Utgave + kapittel, eller forelesningstittel + moduluke. Aldri selve PDF-en. */
  citation: z.string().min(1),
  /** Kort navn til tabeller, f.eks. «Forelesning «Glykolyse», uke 13». Utelatt = hele `citation`. */
  short: z.string().min(1).optional(),
  note: Nb.optional(),
})

/* ---------- kompartmenter ---------- */

export const Compartment = z.strictObject({
  /** extracellular, plasma-membrane, cytosol, omm, ims, imm, matrix */
  id: Id,
  name: Name,
  kind: z.enum(['space', 'membrane']),
  /** Rommet dette ligger inni (brukes til nøsting i tegningen). */
  parent: Id.optional(),
  /** Bare for membraner: [ytre side, indre side]. */
  separates: z.tuple([Id, Id]).optional(),
  organelle: z.enum(['mitochondrion', 'er', 'peroxisome', 'nucleus']).optional(),
  note: Nb.optional(),
  review: ReviewOrDraft,
})

/* ---------- metabolitter ---------- */

export const Metabolite = z.strictObject({
  id: Id,
  name: Name,
  /**
   * main = tegnes som stasjon på linjen.
   * currency = tegnes som sidebue (ATP, NADH, Pi, CO₂, H₂O ...).
   * ion = H⁺, Mg²⁺ ...
   * electron-carrier = koenzym Q, cytokrom c.
   * regulator-only = finnes bare som regulator (f.eks. fruktose-2,6-bisfosfat).
   * signal = hormon eller annet signal som bare opptrer i `regulation.by`
   *   (insulin, glukagon). Flyttes til en egen signal-type i en senere milepæl; id-en beholdes.
   */
  kind: z.enum(['main', 'currency', 'ion', 'electron-carrier', 'regulator-only', 'signal']),
  /** Antall karbonatomer. Slår på karbonsjekken for reaksjoner der alle hovedstoffer har tallet. */
  carbons: z.number().int().nonnegative().optional(),
  /**
   * Konservert par: `atp` har `pairedWith: adp` og `adp` har `pairedWith: atp`.
   * I hver reaksjon må summen av paret være uendret (brukes ATP, må ADP dannes).
   * Må være gjensidig.
   */
  pairedWith: Id.optional(),
  /** Tegnes som større knutepunkt-stasjon. */
  hub: z.boolean().default(false),
  /** Sitter bundet til enzymet (FADH₂, lipoamid) og tegnes aldri som fritt molekyl. */
  enzymeBound: z.boolean().default(false),
  /** Membraner (kompartment-id) stoffet ikke kan krysse. */
  cannotCross: z.array(Id).default([]),
  /** Forgreninger til andre veier (også `planned`). Tegnes som grå stubber. */
  junctions: z.array(z.strictObject({ pathway: Id, note: Nb })).default([]),
  /** ChEBI-id for manuell kontroll. Utelates hvis den ikke er slått opp. */
  chebi: z.string().min(1).optional(),
  note: Nb.optional(),
  review: ReviewOrDraft,
})

/* ---------- enzymer ---------- */

export const Cofactor = z.strictObject({
  /** F.eks. tiaminpyrofosfat (thiamine pyrophosphate, TPP). */
  name: Name,
  role: z.enum(['coenzyme', 'prosthetic-group', 'metal-ion']),
  vitamin: z.enum(['B1', 'B2', 'B3', 'B5', 'B6', 'B7', 'B9', 'B12']).optional(),
  note: Nb.optional(),
})

export const Subunit = z.strictObject({
  id: Id,
  name: Name,
  cofactors: z.array(Cofactor).default([]),
  /** Andre enzym-id-er som bruker samme subenhet. */
  sharedWith: z.array(Id).default([]),
  note: Nb.optional(),
})

export const Isozyme = z.strictObject({
  /** Unik innenfor enzymet, f.eks. `glucokinase`, `pk-l`. */
  id: Id,
  name: Name,
  genes: z.array(z.string().min(1)).default([]),
  /** Vevs-id-er (liver, skeletal-muscle, brain, erythrocyte ...). Valideres mot vev først i en senere milepæl. */
  tissues: z.array(Id),
  /** Km, Vmax, hva som regulerer denne isoformen. */
  properties: Nb,
})

export const Enzyme = z
  .strictObject({
    id: Id,
    name: Name,
    kind: z.enum([
      'enzyme',
      'multienzyme-complex',
      'respiratory-complex',
      'transporter',
      'uncoupling-protein',
    ]),
    /** EC-nummer. Skriv i anførselstegn, og utelat det hvis du ikke er sikker. */
    ec: z.string().min(1).optional(),
    genes: z.array(z.string().min(1)).default([]),
    cofactors: z.array(Cofactor).default([]),
    subunits: z.array(Subunit).default([]),
    isozymes: z.array(Isozyme).default([]),
    note: Nb.optional(),
    review: Review,
  })
  // Isoform- og subenhet-id-er er nøkler innenfor enzymet og må være unike der.
  .superRefine((enzyme, ctx) => {
    for (const field of ['isozymes', 'subunits'] as const) {
      const seen = new Set<string>()
      enzyme[field].forEach((item, index) => {
        if (seen.has(item.id)) {
          ctx.addIssue({
            code: 'custom',
            path: [field, index, 'id'],
            message: `id «${item.id}» er brukt to ganger i ${field}`,
          })
        }
        seen.add(item.id)
      })
    }
  })

/* ---------- regulering ---------- */

export const Regulation = z.strictObject({
  /** Metabolitt-id. Hormoner legges inntil videre inn som metabolitt med `kind: signal`. */
  by: Id,
  effect: z.enum(['activates', 'inhibits']),
  mechanism: z.enum([
    'allosteric',
    'covalent',
    'induction',
    'repression',
    'product-inhibition',
    'substrate-availability',
    'sequestration',
    'respiratory-control',
    /**
     * Regulatoren virker ikke på enzymet selv, men endrer mengden av en annen regulator
     * (et hormon som styrer nivået av en allosterisk effektor). Kjeden står i `via`.
     */
    'indirect',
  ]),
  /** Kjeden frem til enzymet, f.eks. «glukagon → cAMP → PKA fosforylerer ...». */
  via: Nb.optional(),
  /** Vevs-id-er. Utelatt = overalt der enzymet finnes. */
  tissues: z.array(Id).optional(),
  /** Gjelder bare én isoform (id fra enzymets `isozymes`). */
  isozyme: Id.optional(),
  note: Nb,
})

/* ---------- reaksjoner ---------- */

export const Participant = z.strictObject({
  /** Metabolitt-id. */
  m: Id,
  /** in = substrat, out = produkt, slik reaksjonen er skrevet (forover). */
  side: z.enum(['in', 'out']),
  /** Støkiometri. Brøk er lov (0.5 O₂). */
  n: z.number().positive().default(1),
  /** main = på den tegnede linjen. co = sidebue (ATP → ADP, NAD⁺ → NADH). */
  role: z.enum(['main', 'co']),
  /** Kompartment-overstyring for transport og protonpumping. */
  at: Id.optional(),
})

export const ReactionFlag = z.enum([
  'rate-limiting',
  'committed',
  'substrate-level-phosphorylation',
  'oxidative-decarboxylation',
  'transport',
  'proton-pumping',
  'uncoupling',
  'anaplerotic',
])

/**
 * Merkelapp i en strukturformel (structures/<metabolitt-id>.yaml), f.eks. `o6`,
 * `phosphate-6`, `carbonyl`. Ordforrådet står i src/structure/schema.ts.
 */
const StructureTag = z
  .string()
  .regex(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/, 'tagg må være kebab-case, f.eks. "phosphate-6"')

/**
 * Hva reaksjonen endrer i strukturformlene. Når reaksjonen er valgt på kartets innerste
 * zoomnivå, utheves disse atomene og bindingene på tegningene av substrat og produkt.
 * Dette er biokjemisk innhold og har egen kontrollstatus.
 */
export const StructureChange = z.strictObject({
  /**
   * Metabolitt-id → taggene som utheves i den metabolittens strukturformel. Metabolitten
   * må være hovedstoff i reaksjonen, og taggene må finnes i strukturen (valideres).
   */
  highlight: z
    .record(Id, z.array(StructureTag).min(1))
    .refine((highlight) => Object.keys(highlight).length > 0, {
      message: 'highlight må nevne minst én metabolitt',
    }),
  /**
   * Hvilke karbonnumre tegningene viser mens reaksjonen er valgt. `origin` = nummeret
   * karbonet har i heksosen, for å følge karbonene gjennom spaltingen. Numrene vises da
   * alltid på tegningene til trinnet, også i panelet. Hovedstoffene må ha opphavsnumre
   * (`origin`) i strukturformelen sin (valideres).
   */
  numbering: z.enum(['own', 'origin']).default('own'),
  note: Nb.optional(),
  review: ReviewOrDraft,
})

export const Reaction = z.strictObject({
  id: Id,
  name: Name,
  /** Enzym-id, eller null for en spontan reaksjon. */
  enzyme: Id.nullable(),
  /** Der enzymet sitter. Kan være en membran. */
  compartment: Id,
  participants: z.array(Participant).min(2),
  reversible: z.boolean(),
  flags: z.array(ReactionFlag).default([]),
  /** ΔG°′ i kJ/mol. Utelates hvis tallet ikke er hentet fra en kilde. */
  deltaG0: z.number().optional(),
  /** Fanen «Kjernen»: det eksamen spør om. */
  core: z.strictObject({
    oneLiner: Nb,
    mustKnow: z.array(Nb).default([]),
    mnemonic: Nb.optional(),
  }),
  explanation: Nb.optional(),
  regulation: z.array(Regulation).default([]),
  /** Hva som utheves i strukturformlene når reaksjonen er valgt. Utelates heller enn å gjette. */
  structureChange: StructureChange.optional(),
  /** Reactome-id for manuell kontroll. Utelates hvis den ikke er slått opp. */
  reactome: z.string().min(1).optional(),
  /** Slår av en automatisk sjekk for denne reaksjonen, med begrunnelse. */
  skipChecks: z
    .strictObject({ which: z.array(z.enum(['pairs', 'carbon'])).min(1), reason: Nb })
    .optional(),
  review: Review,
})

/* ---------- veier ---------- */

export const Step = z.strictObject({
  reaction: Id,
  /** `reverse` på en irreversibel reaksjon feiler valideringen. */
  dir: z.enum(['forward', 'reverse']).default('forward'),
  /** Antall ganger per enhet av `per` (glykolysens trinn 6–10: 2). */
  times: z.number().positive().default(1),
  /** Fasenavn som vises i banearket, f.eks. «Investeringsfasen». */
  phase: z.string().min(1).optional(),
  /**
   * Merknad som bare gjelder dette trinnet i denne veien, og som vises i banearket.
   * Brukes særlig når veien gjenbruker en reaksjon baklengs (`dir: reverse`): tekstene
   * på reaksjonen (`core`) er skrevet for den retningen reaksjonen står i.
   */
  note: Nb.optional(),
})

/** Statusen til en vei. Se `Pathway.status`. */
export const PathwayStatus = z.enum(['active', 'drafted', 'planned'])

/** Formen på en vei. Se `Pathway.topology`. */
export const PathwayTopology = z.enum(['linear', 'cycle', 'branched', 'spiral'])

export const Pathway = z.strictObject({
  id: Id,
  name: Name,
  /**
   * active = har trinn og vises i kart og baneark. Skal ha en layoutfil.
   * drafted = innholdet finnes, men veien er ikke tegnet på kartet ennå. Har trinn og får
   *   all innholdsvalidering (referanser, sammenheng, par, karbon, nettoregnskap), men er
   *   unntatt fra layoutreglene. Vises i banearket med eget merke. På kartet beholder den
   *   det reserverte området sitt og ser ut som en planlagt vei.
   * planned = bare navn, slik at stubber og `junctions` kan peke hit. Ingen trinn ennå.
   */
  status: PathwayStatus,
  /**
   * Formen på veien. Bestemmer hvilken sammenhengssjekk som kjøres. Utelatt = linear.
   * linear = hvert trinn bruker et hovedprodukt fra trinnet før.
   * cycle = som linear, og første trinn bruker i tillegg et hovedprodukt fra siste trinn.
   * branched = flere grener (f.eks. to innganger til samme kjede). Ingen sammenhengssjekk.
   * spiral = samme runde gjentas på et stadig kortere substrat (β-oksidasjon), med
   *   `times` på trinnene. Ingen sammenhengssjekk.
   */
  topology: PathwayTopology.optional(),
  compartments: z.array(Id).default([]),
  /** Metabolitten ett gjennomløp regnes per (glucose, pyruvate, acetyl-coa). */
  per: Id.optional(),
  steps: z.array(Step).default([]),
  /**
   * Håndskrevet nettoregnskap med fortegn (metabolitt-id → antall; forbruk er negativt).
   * Testes mot summen som regnes ut fra reaksjonene, så det kan ikke stå feil her.
   */
  net: z.record(Id, z.number()).default({}),
  summary: Nb.optional(),
  regulationSummary: Nb.optional(),
  review: Review,
})

/* ---------- layout (bare geometri; deler kun id-er med innholdet) ---------- */

/** [x, y] */
export const Pt = z.tuple([z.number(), z.number()])
/** [x, y, bredde, høyde] */
export const Rect = z.tuple([z.number(), z.number(), z.number().positive(), z.number().positive()])
/** Hvilken side av noden navnet står på. */
export const Compass = z.enum(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'])

/**
 * Nodenøkkel: `pyruvate`, eller `pyruvate@matrix` når samme metabolitt har en node
 * i flere kompartmenter. I en `membrane-row`-mal er kjedenøklene enzym-id-er.
 */
export const NodeKey = z
  .string()
  .regex(
    /^[a-z0-9]+(-[a-z0-9]+)*(@[a-z0-9]+(-[a-z0-9]+)*)?$/,
    'nodenøkkel skrives som "metabolitt-id" eller "metabolitt-id@kompartment-id"',
  )

export const CompartmentShape = z
  .strictObject({
    /** Rektangel i verdenskoordinater. */
    rect: Rect.optional(),
    /** Hjørneradius for `rect` (mitokondriet tegnes som avrundet rektangel). */
    radius: z.number().nonnegative().optional(),
    /** SVG-path i verdenskoordinater, som alternativ til `rect`. */
    path: z.string().min(1).optional(),
    /** Plassering av kompartmentnavnet. Utelatt = øvre venstre hjørne av formen. */
    labelAt: Pt.optional(),
  })
  .refine((s) => (s.rect === undefined) !== (s.path === undefined), {
    message: 'oppgi enten rect eller path (ikke begge)',
  })

/** layout/world.yaml */
export const WorldLayout = z.strictObject({
  /** Verdens størrelse [bredde, høyde], f.eks. [6000, 4000]. */
  size: z.tuple([z.number().positive(), z.number().positive()]),
  /** Rutenett for snapping. Ingen vinkelregler. */
  grid: z.number().positive().default(20),
  /**
   * Kompartment-id → form. Tegnes i rekkefølgen de står i filen (ytterst først).
   * Om formen fylles (space) eller tegnes som bånd (membrane) bestemmes av innholdet.
   */
  compartments: z.record(Id, CompartmentShape).default({}),
  /** Reservert område for hver vei, også de som ikke er bygget. */
  zones: z
    .array(
      z.strictObject({
        pathway: Id,
        rect: Rect,
        /** Der navnet står. Utelatt = midt i området. Brukes når midten ligger på en membran. */
        labelAt: Pt.optional(),
      }),
    )
    .default([]),
})

export const LayoutTemplate = z.discriminatedUnion('kind', [
  /**
   * Node i ligger på i × spacing fra origo langs `angle`.
   * Vinkel i grader med SVG-akser: 0 = mot høyre, 90 = rett ned.
   */
  z.strictObject({
    kind: z.literal('linear'),
    angle: z.number().default(90),
    spacing: z.number().positive(),
  }),
  /**
   * Nodene fordeles jevnt på en sirkel med sentrum i origo.
   * startAngle i grader med SVG-akser: 0 = mot høyre, -90 = rett opp.
   */
  z.strictObject({
    kind: z.literal('cycle'),
    radius: z.number().positive(),
    startAngle: z.number().default(-90),
    clockwise: z.boolean().default(true),
  }),
  /** Enzymer på rekke langs en membran, i × spacing mot høyre fra origo. */
  z.strictObject({ kind: z.literal('membrane-row'), membrane: Id, spacing: z.number().positive() }),
  /** Ingen mal: hver kjedenode må ha `nodes.<nøkkel>.at`. */
  z.strictObject({ kind: z.literal('free') }),
])

/**
 * Hvor strukturformelen står på innerste zoomnivå. Navnet står da rett over tegningen.
 * Utelatt = samme side som navnet (`label`), uten forskyvning.
 */
export const StructurePlacement = z.strictObject({
  /** Siden av stasjonen tegningen står på. Utelatt = samme side som `label`. */
  side: Compass.optional(),
  /** Forskyvning [dx, dy] i verdensenheter fra standardplassen på den siden. */
  offset: Pt.optional(),
})

export const NodeLayout = z.strictObject({
  /** Eksplisitt LOKAL posisjon. Erstatter malens plassering. */
  at: Pt.optional(),
  /** For noder utenfor kjeden: plasseres på samme sted som denne noden, pluss `offset`. */
  beside: NodeKey.optional(),
  /** Legges til posisjonen fra malen, `at` eller `beside`. */
  offset: Pt.optional(),
  /** Hvilken side navnet står på. Settes for hånd; ingen automatisk kollisjonsløsning. */
  label: Compass.default('E'),
  /** Plassering av strukturformelen på innerste zoomnivå. */
  structure: StructurePlacement.optional(),
})

export const EdgeLayout = z.strictObject({
  route: z.enum(['straight', 'arc', 'ortho']).default('straight'),
  /** Lokale knekkpunkter mellom substrat og produkt. */
  via: z.array(Pt).default([]),
  /** Hvor langs kanten enzymnavnet står (0 = ved substratet, 1 = ved produktet). */
  enzymeAt: z.number().min(0).max(1).default(0.5),
  /** Siden enzymnavnet står på, sett i reaksjonens retning. Kofaktorbuene går på motsatt side. */
  side: z.enum(['left', 'right']).default('right'),
})

/** layout/<vei-id>.yaml */
export const PathwayLayout = z.strictObject({
  pathway: Id,
  /** Eneste verdenskoordinat. Alt annet i filen er lokalt og regnes fra dette punktet. */
  origin: Pt,
  template: LayoutTemplate,
  /** Ordnede nodenøkler som malen plasserer. */
  chain: z.array(NodeKey).default([]),
  /** Overstyring per node, og plassering av noder utenfor kjeden (sidegreiner). */
  nodes: z.record(NodeKey, NodeLayout).default({}),
  /** Overstyring per reaksjon (reaksjons-id). Reaksjoner uten innføring bruker standardverdiene. */
  edges: z.record(Id, EdgeLayout).default({}),
  /** Stiplet kopi av en node som er plassert et annet sted, med «gå til»-lenke. */
  ghosts: z
    .array(z.strictObject({ node: NodeKey, at: Pt, label: Compass.default('E') }))
    .default([]),
  /** Grå stubb fra en node til en annen (gjerne ubygget) vei. */
  ports: z.array(z.strictObject({ from: NodeKey, toPathway: Id, at: Pt, label: Nb })).default([]),
})

/* ---------- typer ---------- */

export type Id = z.infer<typeof Id>
export type Name = z.infer<typeof Name>
export type SourceRef = z.infer<typeof SourceRef>
export type Review = z.infer<typeof Review>
export type Source = z.infer<typeof Source>
export type Compartment = z.infer<typeof Compartment>
export type Metabolite = z.infer<typeof Metabolite>
export type Cofactor = z.infer<typeof Cofactor>
export type Subunit = z.infer<typeof Subunit>
export type Isozyme = z.infer<typeof Isozyme>
export type Enzyme = z.infer<typeof Enzyme>
export type Regulation = z.infer<typeof Regulation>
export type Participant = z.infer<typeof Participant>
export type ReactionFlag = z.infer<typeof ReactionFlag>
export type StructureChange = z.infer<typeof StructureChange>
export type Reaction = z.infer<typeof Reaction>
export type Step = z.infer<typeof Step>
export type PathwayStatus = z.infer<typeof PathwayStatus>
export type PathwayTopology = z.infer<typeof PathwayTopology>
export type Pathway = z.infer<typeof Pathway>
export type Pt = z.infer<typeof Pt>
export type Rect = z.infer<typeof Rect>
export type Compass = z.infer<typeof Compass>
export type NodeKey = z.infer<typeof NodeKey>
export type CompartmentShape = z.infer<typeof CompartmentShape>
export type WorldLayout = z.infer<typeof WorldLayout>
export type LayoutTemplate = z.infer<typeof LayoutTemplate>
export type StructurePlacement = z.infer<typeof StructurePlacement>
export type NodeLayout = z.infer<typeof NodeLayout>
export type EdgeLayout = z.infer<typeof EdgeLayout>
export type PathwayLayout = z.infer<typeof PathwayLayout>

export type Direction = Step['dir']

/** Typene som har egen id og egen fil(gruppe) under content/. */
export const ENTITY_KINDS = [
  'source',
  'compartment',
  'metabolite',
  'enzyme',
  'reaction',
  'pathway',
] as const
export type EntityKind = (typeof ENTITY_KINDS)[number]
