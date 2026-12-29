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

/** Første og siste moduluke i blokken. Moduluke er ukenummeret i blokken, aldri kalenderuke. */
export const MODULE_WEEK_MIN = 10
export const MODULE_WEEK_MAX = 30

/** En moduluke: heltall fra 10 til 30. */
export const ModuleWeekNumber = z
  .number()
  .int('moduluke skrives som et heltall')
  .min(MODULE_WEEK_MIN, `moduluke er et tall fra ${MODULE_WEEK_MIN} til ${MODULE_WEEK_MAX}`)
  .max(MODULE_WEEK_MAX, `moduluke er et tall fra ${MODULE_WEEK_MIN} til ${MODULE_WEEK_MAX}`)

export const Source = z.strictObject({
  id: Id,
  kind: z.enum(['textbook', 'course-guide', 'lecture', 'exam', 'article', 'guideline', 'database']),
  /** Utgave + kapittel, eller forelesningstittel + moduluke. Aldri selve PDF-en. */
  citation: z.string().min(1),
  /**
   * Moduluken forelesningen hører til (10–30). Påkrevd i praksis for `kind: lecture`:
   * ukevisningen på kartet og i banearket regnes ut fra dette feltet, ikke fra teksten i
   * `citation`. Valideringen krever at tallet er det samme som «moduluke N» i `citation`.
   */
  moduleWeek: ModuleWeekNumber.optional(),
  /** Kort navn til tabeller, f.eks. «Forelesning «Glykolyse», moduluke 13». Utelatt = hele `citation`. */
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
  organelle: z.enum(['mitochondrion', 'er', 'peroxisome', 'nucleus', 'golgi']).optional(),
  /** Kort navn der plassen er liten (regnskapet i reisen: «8 matriks»). Utelatt: `name.nb`. */
  short: Nb.optional(),
  note: Nb.optional(),
  review: ReviewOrDraft,
})

/* ---------- mikroskopi ---------- */

/** Figurene som er tegnet i src/map/panel/HistologyFigure.svelte. */
export const HISTOLOGY_FIGURES = [
  'nucleus',
  'mitochondrion',
  'glycogen',
  'rough-er',
  'golgi',
  'lysosome',
] as const

/** Vevssnittene som er tegnet i src/map/panel/SectionFigure.svelte. */
export const SECTION_FIGURES = [
  'liver',
  'skeletal-muscle',
  'adipose',
  'erythrocyte',
  'kidney',
  'small-intestine',
] as const

/**
 * «I mikroskopet»: hvordan noe på kartet ser ut i mikroskopet. `lookFor` er nummerert i samme
 * rekkefølge som tallene i figuren.
 */
export const Histology = z.strictObject({
  id: Id,
  name: Name,
  /** Preparatet strukturen er lettest å se i, f.eks. «plasmacelle». */
  specimen: Nb,
  /** Ingressen: hva strukturen gjør, knyttet til kartet. */
  role: Nb,
  figure: z.enum([...HISTOLOGY_FIGURES, ...SECTION_FIGURES]),
  /**
   * Et vev (id-en i content/tissue-activity/): panelet viser hvilke veier som går der, og kan
   * fremheve dem på kartet.
   */
  tissue: Id.optional(),
  lookFor: z.array(z.strictObject({ name: Nb, text: Nb })).min(1),
  /** Et spørsmål å svare på før svaret vises. */
  question: z.strictObject({ prompt: Nb, answer: Nb }).optional(),
  /** Det på kartet innføringen hører til. */
  compartments: z.array(Id).default([]),
  metabolites: z.array(Id).default([]),
  pathways: z.array(Id).default([]),
  /** Modulukene med kurset eller forelesningen. */
  moduleWeeks: z.array(ModuleWeekNumber).default([]),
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
  /**
   * Fargefamilien sidebuen får på kartet når stoffet er med i den: `energy` for
   * energibærere (ATP/ADP), `redox` for elektronbærere (NAD⁺/NADH). Utelatt = nøytral bue.
   * Bare en visningshjelp: teksten ved buen sier alltid hvilket stoff det er.
   */
  arc: z.enum(['energy', 'redox']).optional(),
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
  /**
   * prosthetic-group = sitter fast på enzymet (TPP, liponsyre, FAD, biotin).
   * cosubstrate = løst bundet koenzym som kommer og går som et substrat (CoA, NAD⁺).
   * coenzyme = koenzym der kilden ikke skiller mellom de to.
   */
  role: z.enum(['coenzyme', 'prosthetic-group', 'cosubstrate', 'metal-ion']),
  vitamin: z.enum(['B1', 'B2', 'B3', 'B5', 'B6', 'B7', 'B9', 'B12']).optional(),
  /**
   * Strukturformlene som viser koenzymet (id-er i structures/), tegnet ved siden av
   * koenzymet i detaljpanelet. To id-er når koenzymet veksler mellom to former (lipoamid
   * og dihydrolipoamid): da tegnes begge, med forskjellen uthevet (`pair` i strukturfilen).
   * En id som også er en metabolitt (eller et alias for en), lenker til den.
   */
  structures: z.array(Id).max(2).default([]),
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

/**
 * En av to former et enzym veksler mellom ved kovalent regulering (fosforylering), slik
 * forelesningen navngir dem: glykogenfosforylase a og b. Kartet bruker formene til å vise
 * hva en kinase eller en fosfatase gjør med enzymet i en signalkaskade.
 */
export const EnzymeForm = z.strictObject({
  /** Merket forelesningen bruker, f.eks. «a» eller «b». */
  label: z.string().min(1).max(3),
  /** Formen bærer en fosfatgruppe. */
  phosphorylated: z.boolean(),
  /** Formen er den aktive. */
  active: z.boolean(),
})

export const EnzymeKind = z.enum([
  'enzyme',
  'multienzyme-complex',
  'respiratory-complex',
  'transporter',
  'uncoupling-protein',
  /** Flere proteiner som arbeider sammen (RNA-polymerasene, transkripsjonsfaktorene). */
  'protein-complex',
  /** RNA og protein sammen (spleisosomet, ribosomet). */
  'ribonucleoprotein',
])

export const Enzyme = z
  .strictObject({
    id: Id,
    name: Name,
    kind: EnzymeKind,
    /** EC-nummer. Skriv i anførselstegn, og utelat det hvis du ikke er sikker. */
    ec: z.string().min(1).optional(),
    genes: z.array(z.string().min(1)).default([]),
    cofactors: z.array(Cofactor).default([]),
    subunits: z.array(Subunit).default([]),
    isozymes: z.array(Isozyme).default([]),
    /**
     * De to formene enzymet veksler mellom ved fosforylering: én aktiv og én inaktiv, og
     * én med og én uten fosfatgruppe. Utelatt = enzymet reguleres ikke slik (eller kilden
     * navngir ikke formene).
     */
    forms: z.array(EnzymeForm).length(2).optional(),
    note: Nb.optional(),
    review: Review,
  })
  // Isoform- og subenhet-id-er er nøkler innenfor enzymet og må være unike der.
  .superRefine((enzyme, ctx) => {
    const forms = enzyme.forms
    if (
      forms &&
      (forms[0].active === forms[1].active ||
        forms[0].phosphorylated === forms[1].phosphorylated ||
        forms[0].label === forms[1].label)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['forms'],
        message:
          'forms er to former med hvert sitt merke: én aktiv og én inaktiv, og én med og én uten fosfatgruppe',
      })
    }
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
    /**
     * Et legemiddel (eller et annet fremmedstoff) som hemmer enzymet: metotreksat,
     * allopurinol. Hvordan det hemmer (kompetitivt, irreversibelt, via et omdannet stoff),
     * står i `note`, fordi forelesningene som regel bare sier «hemmer». Regulatoren er en
     * metabolitt med `kind: regulator-only`, slik 2,4-dinitrofenol er.
     */
    'drug',
  ]),
  /** Kjeden frem til enzymet, f.eks. «glukagon → cAMP → PKA fosforylerer ...». */
  via: Nb.optional(),
  /** Vevs-id-er. Utelatt = overalt der enzymet finnes. */
  tissues: z.array(Id).optional(),
  /** Gjelder bare én isoform (id fra enzymets `isozymes`). */
  isozyme: Id.optional(),
  /**
   * Leddet regulatoren virker gjennom: en annen regulator (metabolitt-id) som selv står
   * med en regulering av samme enzym i samme liste. Glukagon virker gjennom cAMP, cAMP
   * gjennom proteinkinase A, og proteinkinase A gjennom fosforylasekinase. Kjeden tegnes
   * da som en signalkaskade på kartet (`cascade` i layouten), og fortegnet på hvert ledd
   * regnes ut av de to reguleringene: samme virkning på enzymet betyr at det første
   * leddet aktiverer det neste. Uten feltet virker regulatoren rett på enzymet.
   */
  through: Id.optional(),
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
  /**
   * Et prosesstrinn (transkripsjon, spleising, translasjon): deltakerne sier hva som går inn
   * og kommer ut, men ligningen er ikke balansert, fordi antallet avhenger av lengden på
   * genet eller mRNA-et. Trinnet teller ikke i noe regnskap, og par- og karbonsjekken
   * gjelder ikke. `reversible` skal være false, og trinnet får merket «prosess».
   */
  'process',
])

/**
 * Merkelapp i en strukturformel (structures/<metabolitt-id>.yaml), f.eks. `o6`,
 * `phosphate-6`, `carbonyl`. Ordforrådet står i src/structure/schema.ts.
 */
const StructureTag = z
  .string()
  .regex(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/, 'tagg må være kebab-case, f.eks. "phosphate-6"')

/** Atom-id i en strukturformel, f.eks. `C2` eller `C1Y`. */
const StructureAtomId = z
  .string()
  .regex(/^[A-Z][A-Za-z0-9]*$/, 'atom-id må begynne med stor bokstav, f.eks. "C2"')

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
  /**
   * Metabolitt-id → atom-id i den metabolittens strukturformel. I detaljpanelet tegnes
   * substrat og produkt ved siden av hverandre slik at atomene som nevnes her, ligger på
   * samme linje. Velg atomer som gjør at det som er felles før og etter, står i samme
   * høyde: som regel samme atom i begge (karbonylkarbonet i pyruvat og i acetyl-CoA).
   * Et stoff som ikke nevnes, midtstilles på linjen. Metabolittene må være hovedstoffer,
   * og atomene må finnes i strukturformlene (valideres).
   */
  align: z.record(Id, StructureAtomId).default({}),
  note: Nb.optional(),
  review: ReviewOrDraft,
})

export const Reaction = z.strictObject({
  id: Id,
  name: Name,
  /** Enzym-id, eller null for en spontan reaksjon. */
  enzyme: Id.nullable(),
  /**
   * Aktiviteten i enzymet som gjør akkurat denne reaksjonen, når samme enzym gjør flere
   * trinn i en vei (avgreningsenzymet: «transferase» og «glukosidase»). Står under
   * enzymnavnet på kartet, så trinnene kan skilles.
   */
  activity: Nb.optional(),
  /** Der enzymet sitter. Kan være en membran. */
  compartment: Id,
  participants: z.array(Participant).min(2),
  reversible: z.boolean(),
  /**
   * `false`: forelesningen oppgir ikke om reaksjonen er reversibel. `reversible` er da satt
   * ut fra ΔG i en tabell, resten av veien, retningen elektronene går eller lærebøker, eller
   * forelesningens pil er i strid med `reversible`. Merket for reversibilitet får «Ikke fra
   * forelesning», og «Spør meg først» spør ikke om det. Begrunnelsen står i review.note.
   *
   * Feltet mangler når forelesningen oppgir retningen på én av tre måter (studentens
   * avgjørelse 20.11.2026, «piler og bypass teller»):
   * 1. med ord: i teksten på lysbildet («Irreversible», «Reversible»), med ord i en figur,
   *    eller om en hel fase eller skyttel trinnet hører til (fase 2 i pentosefosfatveien,
   *    malat-aspartat-skyttelen);
   * 2. med pil: en figur eller en ligning på et lysbilde tegner trinnet med enveispil eller
   *    dobbeltpil (likevektspil, eller piler begge veier), og det stemmer med `reversible`;
   * 3. som omkjøring: trinnet er en av omkjøringene (bypass) i glukoneogeneseforelesningen,
   *    eller glykolysetrinnet en omkjøring går rundt. Begge er da irreversible.
   * ΔG i en tabell alene teller ikke, og lærebøker alene teller ikke. Tegner forelesningen
   * pilen i strid med `reversible`, beholdes feltet, og avviket står i notatet.
   * Slik regelen er brukt når kildene spriker (til studentens avgjørelse): ord og omkjøring
   * går foran piler, og blant pilene er det nok at én figur som tegner selve trinnet,
   * stemmer med `reversible`. En pil for et annet trinn med samme kjemi teller ikke.
   * tests/reversible-in-lecture.test.ts har listen over trinnene uten feltet, med belegg og
   * sidetall, og krever at alle andre har det.
   *
   * Merket og spørsmålet gjelder bare reaksjoner med reactionKind reversible eller
   * irreversible. På en transport (flagget transport) eller et trinn med drivenBy viser
   * merket «transport» eller «drevet av», og feltet har ingen synlig virkning der. Det er
   * likevel satt etter samme regel, så det stemmer om merket en gang viser retningen.
   */
  reversibleInLecture: z.literal(false).optional(),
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
  /**
   * Det som driver reaksjonen uten å stå i ligningen: et stoff som strømmer gjennom
   * enzymet fra ett kompartment til et annet, i et antall kilden ikke oppgir (H⁺ gjennom
   * ATP-syntasen). Tegnes som en pil gjennom enzymet uten tall, og er ikke med i
   * nettoregnskapet. Har kilden et tall, skrives stoffet som deltaker med `at` i stedet.
   */
  drivenBy: z.array(z.strictObject({ m: Id, from: Id, to: Id })).default([]),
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

/** Se `Pathway.moduleWeeks`. */
export const PathwayModuleWeeks = z
  .strictObject({
    /** Uken veien først og fremst hører til. */
    primary: ModuleWeekNumber,
    /** Andre uker veien også tas opp i (repetisjon, stikkord i en senere uke). */
    also: z.array(ModuleWeekNumber).default([]),
    /** Hva ukene bygger på, og hva som må bekreftes. Vises i detaljpanelet. */
    note: Nb,
  })
  .superRefine((weeks, ctx) => {
    weeks.also.forEach((week, index) => {
      if (week === weeks.primary || weeks.also.indexOf(week) !== index) {
        ctx.addIssue({
          code: 'custom',
          path: ['also', index],
          message:
            week === weeks.primary
              ? `moduluke ${week} står allerede som primary`
              : `moduluke ${week} står to ganger i also`,
        })
      }
    })
  })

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
  /**
   * Overstyring av modulukene veien hører til. Uten feltet regnes ukene ut fra kildene
   * til trinnene (src/derive/moduleWeeks.ts). Bruk det bare der utregningen ikke kan vite
   * svaret: en planlagt vei uten trinn, eller en vei som foreleses i én uke og repeteres
   * i en annen. `note` sier hva ukene bygger på, og vises i detaljpanelet.
   */
  moduleWeeks: PathwayModuleWeeks.optional(),
  /**
   * Veien er en annen inngang til den samme kjeden som veien det pekes på
   * (elektrontransportkjeden fra suksinat → oksidativ fosforylering). Fokus på den veien
   * tar med denne (src/derive/focus.ts). Den andre veien får ikke følge denne veien.
   */
  entryTo: Id.optional(),
  /**
   * Én kort linje under navnet på kartet når hele cellen vises (bare hovedveiene, rang 1 i
   * layout/world.yaml). Utelatt = hovedstoffene i nettoregnskapet («glukose → 2 pyruvat»).
   * Brukes der nettoregnskapet ikke sier det viktigste om veien.
   */
  tagline: Nb.optional(),
  /**
   * Hvordan det veien bruker, kommer frem til den: teksten til den prikkede etappen av
   * hovedlinjen inn til veien (`links` i layout/world.yaml) når hele cellen vises, i title
   * og skjermleseretiketten.
   */
  inflow: Nb.optional(),
  review: Review,
})

/* ---------- moduluker (content/module-weeks.yaml) ---------- */

/**
 * Én moduluke i blokken, slik ukevisningen omtaler den. Filen er valgfri, og en uke uten
 * innføring vises bare med nummeret sitt. `marks` er for støtteuker uten egne veier: hva
 * på kartet uken likevel angår. Det som markeres slik, regnes ikke som forelest i uken.
 */
export const ModuleWeek = z.strictObject({
  week: ModuleWeekNumber,
  /** Temaet for uken i blokkplanen, f.eks. «Intermediær metabolisme I». */
  title: Nb,
  /**
   * core = uken har metabolske veier på kartet. support = støtteuke: ingen egne veier,
   * men stoff kartet bygger på (membraner, enzymkinetikk).
   */
  role: z.enum(['core', 'support']),
  /** Vises sammen med oppsummeringen for uken. Si fra om det uken har lite av på kartet. */
  note: Nb.optional(),
  /** Støtteuker: det på kartet som bruker stoffet fra uken. */
  marks: z
    .strictObject({
      /** Kompartmenter (som regel membraner) som markeres. */
      compartments: z.array(Id).default([]),
      /** Trinn med ett av disse flaggene markeres. */
      reactionFlags: z.array(ReactionFlag).default([]),
      /** Trinn der enzymet er av en av disse typene markeres. */
      enzymeKinds: z.array(EnzymeKind).default([]),
    })
    .optional(),
  /** En annen visning i appen som dekker stoffet fra uken. */
  link: z.enum(['kinetics']).optional(),
  review: ReviewOrDraft,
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
    /** Flere steder på kartet der samme rom er tegnet (ER-lumen i det ru ER-et). */
    also: z.array(Rect).optional(),
    /** Hjørneradius for `rect` (mitokondriet tegnes som avrundet rektangel). */
    radius: z.number().nonnegative().optional(),
    /** SVG-path i verdenskoordinater, som alternativ til `rect`. */
    path: z.string().min(1).optional(),
    /** Plassering av kompartmentnavnet. Utelatt = øvre venstre hjørne av formen. */
    labelAt: Pt.optional(),
    /**
     * Bare for membraner som tegnes av layout/cell.yaml: navnet festes til nærmeste punkt
     * på den tegnede membranen, legges langs den og står like utenfor (1) eller innenfor (-1).
     */
    labelSide: z.union([z.literal(1), z.literal(-1)]).optional(),
    /**
     * Laveste navnetrinn i nivået «celle» navnet vises på (src/map/lod.ts, nameTier), eller
     * `mid`: først fra nivået «vei». Utelatt = 0. De minst viktige kompartmentnavnene viker
     * for veinavnene og landemerkene når hele cellen vises.
     */
    nameFrom: z
      .union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal('mid')])
      .optional(),
  })
  .refine((s) => (s.rect === undefined) !== (s.path === undefined), {
    message: 'oppgi enten rect eller path (ikke begge)',
  })

/* ---------- nivået «celle»: veiene som linjer og navn (layout/world.yaml) ---------- */

/**
 * Familien en vei hører til på kartet: en redaksjonell gruppering for kartet, ikke
 * foreleserens inndeling.
 */
export const RouteFamily = z.enum(['carb', 'energy', 'lipid', 'nitrogen', 'gene', 'other'])

/** Rang på kartet: 1 hovedvei, 2 vei, 3 sidevei. */
export const RouteRank = z.union([z.literal(1), z.literal(2), z.literal(3)])

/** Navnetrinnene i nivået «celle» (src/map/lod.ts, nameTier): 0 telefon … 3 stor skjerm. */
export const NameTier = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)])

export const TextAnchorSchema = z.enum(['start', 'middle', 'end'])

/** Én plassering av et navn: et punkt i verden og en forskyvning i skjermpiksler. */
const NamePlace = z.strictObject({
  /** Punktet i verden navnet henger i. */
  at: Pt,
  anchor: TextAnchorSchema.default('start'),
  /** [dx, dy] i skjermpiksler fra punktet til midten av første linje (fast ved all zoom). */
  offset: Pt.default([0, 0]),
  /** Linjedeling. Utelatt = én linje. */
  lines: z.array(Nb).min(1).optional(),
  /**
   * Plasseringen får berøre en membran (src/derive/far.ts, membraneObstacles). Ellers går
   * også en håndsatt plassering klar av dem. Bare der rommet er smalere enn navnet, med en
   * kommentar om hvorfor.
   */
  overMembrane: z.boolean().optional(),
})

/** En plassering for noen av navnetrinnene (RouteName.alt). */
const AltNamePlace = NamePlace.extend({
  from: NameTier.optional(),
  until: NameTier,
  /** Tettere skrift (rang 1), som inne i ringen. */
  compact: z.boolean().optional(),
  /** false = uten undertittel (rang 1); ukeflagget står da etter navnet. */
  sub: z.boolean().optional(),
})

/**
 * Navnet på en vei i nivået «celle». Alt er valgfritt: uten felt finner
 * src/derive/far.ts plassen selv. `at` er en håndsatt plassering som prøves først.
 */
export const RouteName = z.strictObject({
  at: Pt.optional(),
  anchor: TextAnchorSchema.optional(),
  offset: Pt.optional(),
  /** Kortnavn. Utelatt = veiens navn i innholdet. */
  text: Nb.optional(),
  lines: z.array(Nb).min(1).optional(),
  /** Plasseringen i `at` får berøre en membran (som NamePlace.overMembrane). */
  overMembrane: z.boolean().optional(),
  /** Navnet står inne i ringen, i tettere skrift. */
  fit: z.enum(['ring']).optional(),
  /** Laveste navnetrinn navnet vises på. Utelatt = etter rang. */
  from: NameTier.optional(),
  /**
   * Andre plasseringer for de små trinnene, hver brukt fra trinnet `from` (utelatt = 0) til
   * og med trinnet `until`, og prøvd før `at`. Den med lavest `until` prøves først.
   */
  alt: z.union([AltNamePlace, z.array(AltNamePlace).min(1)]).optional(),
})

/** En vei som ikke er tegnet ennå: en prikket antydning fra et knutepunkt. */
export const RouteHint = z.strictObject({
  /** Stasjonen (nodenøkkel) streken går fra. Utelatt = stasjonen en stubb (`ports`) går fra. */
  from: NodeKey.optional(),
  /** Knekkpunkter i verden på vei fra stasjonen, der en rett strek ville krysset noe. */
  via: z.array(Pt).default([]),
  /** line = prikket strek, ring = strek og ring, spiral = strek og spiral. Utelatt = etter topologien. */
  shape: z.enum(['line', 'ring', 'spiral']).optional(),
  name: NamePlace.partial().extend({ text: Nb.optional() }).optional(),
})

/** layout/world.yaml */
export const WorldLayout = z.strictObject({
  /** Verdens størrelse [bredde, høyde], f.eks. [6000, 4000]. */
  size: z.tuple([z.number().positive(), z.number().positive()]),
  /** Verdens øvre venstre hjørne. Negativ x når verden har vokst mot vest. */
  origin: z.tuple([z.number(), z.number()]).default([0, 0]),
  /** Rutenett for snapping. Ingen vinkelregler. */
  grid: z.number().positive().default(20),
  /**
   * Kompartment-id → form. Tegnes i rekkefølgen de står i filen (ytterst først).
   * Om formen fylles (space) eller tegnes som bånd (membrane) bestemmes av innholdet.
   */
  compartments: z.record(Id, CompartmentShape).default({}),
  /** Reservert område for hver vei, også de som ikke er bygget. */
  /**
   * Celletypen kartet tegner (vevs-id, som i `regulation.tissues`). En regulering som bare
   * gjelder i andre vev, merkes med vevet på kartet.
   */
  tissue: Id.optional(),
  zones: z
    .array(
      z.strictObject({
        pathway: Id,
        rect: Rect,
        /**
         * Veien er en del av en større vei og ligger inne i området til den (vei-id):
         * elektrontransport fra suksinat, ATP-syntese og frikopling ligger i området for
         * oksidativ fosforylering, og glyserol-3-fosfat-skyttelen inne i sløyfen til
         * malat-aspartat-skyttelen. Et slikt delområde har ikke egen linje og eget navn i
         * nivået «celle»: linjen og navnet til den større veien står for det.
         */
        within: Id.optional(),
        /**
         * Området hører til en annen vei uten å ligge inne i området til den (vei-id):
         * en variant av veien (glukoneogenese fra alanin står ved pyruvat, langt fra
         * returløpet til glukoneogenesen). Som et delområde har det ikke eget navn i
         * nivået «celle». Peker feltet på veien selv, er dette et ekstra område for den
         * samme veien: den delen av den som ligger et annet sted (trinnet i ER-lumen).
         * Hovedområdet til en vei står da først i listen.
         */
        partOf: Id.optional(),
        /** Familien veien hører til på kartet (se `families`). */
        family: RouteFamily.optional(),
        /** Rang på kartet: 1 hovedvei, 2 vei, 3 sidevei. */
        rank: RouteRank.optional(),
        /** Veien er en del av hovedlinjen fra glukose i blodet til ATP. */
        mainline: z.boolean().default(false),
        /** Navnet i nivået «celle» (bare for områdene som har eget navn). */
        name: RouteName.optional(),
        /** Antydningen for en vei som ikke er tegnet. */
        hint: RouteHint.optional(),
      }),
    )
    .default([]),
  /**
   * Familiene veiene grupperes i på kartet (nivået «celle»). Når blokken finnes, må hvert
   * område ha `family` og `rank`.
   */
  families: z
    .partialRecord(
      RouteFamily,
      z.strictObject({
        name: Nb,
        letter: z.string().max(1),
        shape: z.enum(['hex', 'circle', 'square', 'diamond', 'triangle', 'none']),
      }),
    )
    .optional(),
  /**
   * Etappene av hovedlinjen som ikke er reaksjoner: prikkede streker mellom to stasjoner.
   * Teksten til etappen (title og skjermleser) kommer fra innholdet (`inflow` på veien
   * `route`). Uten den sier etiketten bare at etappen ikke er en reaksjon.
   */
  links: z
    .array(
      z.strictObject({
        id: Id,
        /** Veien etappen hører til. */
        route: Id,
        from: NodeKey,
        to: NodeKey,
        /** Banen i verden. Utelatt = rett strek mellom stasjonene. */
        d: z.string().min(1).optional(),
      }),
    )
    .default([]),
  /**
   * Knutepunkter som har navn når hele cellen vises. Nøkkelen er en stasjon i en vei, eller
   * en stasjon som bare står her (med `at`): glukose i blodet og ATP til cellens arbeid.
   */
  landmarks: z
    .record(
      NodeKey,
      z.strictObject({
        /** Posisjon i verden, bare for en stasjon ingen vei plasserer. */
        at: Pt.optional(),
        /** Stedsnavnet. Utelatt = metabolittens navn. */
        name: Nb.optional(),
        /** Kortere navn på det minste trinnet. */
        short: Nb.optional(),
        /** Siden navnet står på først. Utelatt = stasjonens egen side. */
        label: Compass.optional(),
        /** start = der hovedlinjen begynner, goal = der den ender. */
        role: z.enum(['start', 'goal']).optional(),
        /** Navnet vises først fra trinn 1. */
        minor: z.boolean().default(false),
        /** Laveste trinn landemerket vises på. */
        from: NameTier.default(0),
      }),
    )
    .default({}),
  /**
   * Blodbåndet over cellen: y fra og til i verden, og navnet på båndet (som et
   * kompartmentnavn, med venstre kant og midten av linjen i `labelAt`).
   */
  blood: z
    .strictObject({
      band: z.tuple([z.number(), z.number()]),
      name: Nb.optional(),
      labelAt: Pt.optional(),
      /**
       * Tegningen av karet (src/cell/blood.ts). Utelatt = båndet tegnes ikke. Alle tall er
       * verdensenheter.
       */
      vessel: z
        .strictObject({
          /** Midtlinjen i veggen mot cellen, fra vest mot øst (Catmull-Rom). */
          near: z.array(Pt).min(2),
          /** Midtlinjen i veggen på motsatt side av karet, fra vest mot øst. */
          far: z.array(Pt).min(2),
          /**
           * Åpningene i veggen: lengde, omtrentlig avstand, frø, og x der det alltid er en
           * (med lengden atLength, utelatt = length).
           */
          openings: z.strictObject({
            length: z.number().positive(),
            atLength: z.number().positive().optional(),
            spacing: z.number().positive(),
            seed: z.number().int(),
            at: z.array(z.number()).default([]),
          }),
          /** Utbulingene der en endotelcelle har kjernen sin. */
          nuclei: z
            .array(
              z.strictObject({
                wall: z.enum(['near', 'far']),
                x: z.number(),
                length: z.number().positive(),
                height: z.number().positive(),
              }),
            )
            .default([]),
          /** De røde blodcellene: plassert med fast frø, aldri over tekst (keepClear). */
          cells: z.strictObject({
            seed: z.number().int(),
            /** Diameter fra og til. */
            size: z.tuple([z.number().positive(), z.number().positive()]),
            /** Avstand langs karet fra og til. */
            step: z.tuple([z.number().positive(), z.number().positive()]),
            /** Luft mot veggens midtlinje. */
            margin: z.number().nonnegative(),
            /** Største vinkel (grader) en celle sett fra siden eller på skrå er vridd. */
            maxTurn: z.number().nonnegative(),
            /** Hver n-te celle tegnes også i nivået «celle». */
            farEvery: z.number().int().positive(),
            /** Ingen celle her (navn og merker fra nivået «vei»). */
            keepClear: z.array(Rect).default([]),
            /** Ingen celle i nivået «celle» her (navnene er større i verden der). */
            keepClearFar: z.array(Rect).default([]),
          }),
        })
        .optional(),
    })
    .optional(),
  /** Boksen «hele cellen» tilpasses til. Utelatt = hele verden. */
  fit: Rect.optional(),
  /**
   * Boksen «hele cellen» tilpasses til på en smal skjerm (telefon). Navnene må ha en minste
   * skala, så der vises metabolismen, og resten av cellen nås ved å dra kartet.
   */
  fitNarrow: Rect.optional(),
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
export const StructurePlacement = z
  .strictObject({
    /** Siden av stasjonen tegningen står på. Utelatt = samme side som `label`. */
    side: Compass.optional(),
    /** Forskyvning [dx, dy] i verdensenheter fra standardplassen på den siden. */
    offset: Pt.optional(),
    /**
     * Plasser tegningen etter ett atom i stedet for etter boksen: atomet `atom` (atom-id i
     * strukturfilen) står i `atomAt`, [dx, dy] i verdensenheter fra stasjonen. Brukes der
     * to nabostasjoner skal ha tegningene på linje som «før og etter» (pyruvat, acetyl-CoA
     * og sitrat): gi dem samme dy og atomene som svarer til hverandre. `side` bestemmer da
     * bare hvilken vei navnet over tegningen er stilt, og `offset` brukes ikke.
     */
    atom: StructureAtomId.optional(),
    atomAt: Pt.optional(),
  })
  .superRefine((placement, ctx) => {
    if ((placement.atom === undefined) !== (placement.atomAt === undefined)) {
      ctx.addIssue({
        code: 'custom',
        path: [placement.atom === undefined ? 'atom' : 'atomAt'],
        message: 'atom og atomAt hører sammen: oppgi begge eller ingen',
      })
    }
    if (placement.atom !== undefined && placement.offset !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['offset'],
        message: 'offset brukes ikke sammen med atom og atomAt: flytt atomAt i stedet',
      })
    }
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
  /**
   * Finjustering av navnet: [dx, dy] i etikettenheter fra standardplassen på den siden.
   * Brukes der et pilhode ellers ville stått helt inntil navnet (stasjoner på en ring).
   */
  labelOffset: Pt.optional(),
  /**
   * Skriv forkortelsen (`abbr`) i stedet for det norske navnet ved stasjonen. Brukes der
   * det er trangt og forkortelsen er det figurene i forelesningen bruker (QH₂, O₂, H₂O).
   * `mid` = forkortelsen bare i nivået «vei», der navnene er så store at de ikke får plass
   * mellom stasjonene på en vannrett rad (sukkerne i pentosefosfatveien). Fra nivået
   * «reaksjon» står navnet med forkortelsen etter, som ellers.
   */
  short: z.union([z.boolean(), z.literal('mid')]).optional(),
  /** Plassering av strukturformelen på innerste zoomnivå. */
  structure: StructurePlacement.optional(),
  /**
   * Stasjonen tegnes som en figur i stedet for en ring. `granule` = et glykogenkorn:
   * en stor rund figur av forgrenede kjeder, som pilene stopper ved kanten av.
   */
  glyph: z.enum(['granule']).optional(),
})

/**
 * Tegnene for proteiner som sitter i en membran og tegnes av en vei (ikke av
 * celletegningen). Formene står i src/cell/proteins.ts.
 */
export const ProteinGlyph = z.enum([
  'complex-i',
  'complex-ii',
  'complex-iii',
  'complex-iv',
  'atp-synthase',
  'carrier',
  'channel',
  'peripheral',
  /** Perifert enzym på innsiden av membranen (matrikssiden av den indre mitokondriemembranen). */
  'peripheral-inside',
])

/**
 * Et enzym som sitter i en membran: tegnet står på membranen (reaksjonens `compartment`),
 * og sporet for trinnet går gjennom det.
 */
export const EdgeProtein = z.strictObject({
  /** Formen (src/cell/proteins.ts). */
  glyph: ProteinGlyph,
  /** LOKAL posisjon. Tegnet festes til nærmeste punkt på den tegnede membranen. */
  at: Pt,
  /** Kort merke inne i tegnet (romertallet for et kompleks). Skjules sammen med enzymnavnene. */
  mark: Nb.optional(),
  /** Usant = trinnummeret tegnes ikke: tegnet selv er det man velger (kompleks I–IV). */
  badge: z.boolean().default(true),
  /** Siden av tegnet enzymnavnet står på (nivået «reaksjon»). */
  label: z.enum(['N', 'E', 'S', 'W']).default('N'),
  /** Finjustering av enzymnavnet: [dx, dy] i verdensenheter. */
  labelOffset: Pt.optional(),
  /**
   * Speilvend tegnet langs membranen. Brukes der banen for det som fraktes sammen med
   * hovedstoffet, skal stå på den andre siden av sporet.
   */
  flip: z.boolean().default(false),
})

export const EdgeLayout = z.strictObject({
  route: z.enum(['straight', 'arc', 'ortho']).default('straight'),
  /** Lokale knekkpunkter mellom substrat og produkt. */
  via: z.array(Pt).default([]),
  /** Hvor langs kanten enzymnavnet står (0 = ved substratet, 1 = ved produktet). */
  enzymeAt: z.number().min(0).max(1).default(0.5),
  /** Siden enzymnavnet står på, sett i reaksjonens retning. Kofaktorbuene går på motsatt side. */
  side: z.enum(['left', 'right']).default('right'),
  /**
   * For trinn med to hovedprodukter (eller to hovedsubstrater): hvor langt fra stasjonen
   * linjen deler seg, i verdensenheter. Trinnummeret står på den felles delen, like før
   * delingen (enzymeAt gjelder ikke da). Kortes automatisk ned på korte kanter.
   */
  forkAt: z.number().positive().default(135),
  /**
   * For trinn med grener: hvor langt fra delingen trinnummeret står, inn på den felles
   * delen, i verdensenheter. Utelatt = 30. Økes der en gren løper inn fra samme side som
   * kofaktorbuen står på, så buen får plass etter sammenløpet. Merket står aldri lenger
   * fra delingen enn halvveis på den felles delen.
   */
  forkBadge: z.number().positive().optional(),
  /** Hjørneradius i knekkpunktene (`via`), i verdensenheter. Utelatt = 60. 0 = skarpt hjørne. */
  corner: z.number().nonnegative().optional(),
  /** Enzymet sitter i en membran og tegnes der. Trinnummeret står da der sporet passerer tegnet. */
  protein: EdgeProtein.optional(),
  /**
   * Hvor langs sporet kofaktorbuen står (0 = ved substratet, 1 = ved produktet). Utelatt =
   * ved trinnummeret. Bare med `protein`, på et trinn uten enzym, eller der plassen ved
   * trinnummeret trengs til noe annet: pilene fra en signalkaskade (`cascade`) eller et
   * vedheng som henger på buen (`pendantOf`).
   */
  arcAt: z.number().min(0).max(1).optional(),
  /**
   * Usant = pilhodene til dette trinnet telles ikke med når kartet avgjør om en stasjon er
   * trang (der tre hoder møtes, tegnes alle mindre). Brukes der et nytt trinn kommer inn
   * fra en side ingen andre hoder står på, så hodene som sto der fra før, ikke endrer
   * størrelse (alanin inn til pyruvat nedenfra). Hodene til trinnet selv tegnes da i
   * vanlig størrelse.
   */
  crowd: z.boolean().default(true),
  /**
   * Bare på et reversibelt trinn: `faint` tegner hodet tilbake (mot veiens retning) lite og
   * blekt. Brukes der retningen må være umiskjennelig og de to endene står tett ved samme
   * tegn (suksinat og fumarat under kompleks II): trinnet er fortsatt reversibelt, men
   * ingen skal lese det som at enzymet lager begge stoffene.
   */
  returnHead: z.enum(['normal', 'faint']).default('normal'),
  /**
   * Bare for et trinn der hovedstoffet er det samme på begge sider (forgreningsenzymet:
   * glykogen → glykogen): trinnet går fra stasjonen til veiens egen stiplede kopi av den,
   * i stedet for i en sløyfe tilbake til stasjonen.
   */
  toCopy: z.boolean().default(false),
  /**
   * Som `toCopy`, men motsatt vei: trinnet går fra veiens stiplede kopi av stasjonen til
   * stasjonen selv. Brukes der trinnet gjentas og har et annet hovedsubstrat i tillegg
   * (forlengelsen i fettsyresyntasen: acyl-ACP + malonyl-CoA → acyl-ACP): sporet går fra det
   * andre hovedsubstratet til stasjonen, og kopien løper inn på det som en gren. Med `toCopy`
   * eller `fromCopy` beholdes de andre hovedstoffene som grener. Settes ikke sammen med
   * `toCopy` (valideringen avviser det).
   */
  fromCopy: z.boolean().default(false),
  /**
   * Usant = trinnummeret blir stående på sporet også i nivået «vei», der vanlige trinnummer
   * ellers flyttes ut til siden (som romben på et hastighetsbegrensende trinn). Brukes der
   * siden er opptatt av et naboområde (UDP-glukose-pyrofosforylase over reguleringen av
   * fruktose-2,6-bisfosfat).
   */
  badgeAside: z.boolean().default(true),
  /**
   * Sant = karbonregnskapet for trinnet står som en linje under enzymnavnet: «C₅ + C₅ ⇌ C₃ + C₇».
   * Tallene regnes ut fra `carbons` på hovedstoffene. Brukes der trinnet bare flytter karbon
   * mellom sukkere (transketolase og transaldolase i pentosefosfatveien), slik foreleseren
   * skriver regnskapet.
   */
  carbons: z.boolean().default(false),
  /**
   * Trinnet tegnes som et vedheng til kofaktorbuen på et annet trinn (reaksjons-id), uten
   * egne stasjoner: hovedsubstratet er et sidestoff som det andre trinnet danner, og
   * produktet er også et sidestoff. Pyrofosfatase henger slik under PPᵢ fra
   * UDP-glukose-pyrofosforylase: «PPᵢ», og under den «+ H₂O → 2 Pᵢ».
   */
  pendantOf: Id.optional(),
})

/**
 * En signalkaskade: reguleringene som virker gjennom et annet ledd (`through` i
 * innholdet), tegnet som merker med piler mellom seg, ved siden av enzymene de ender i.
 * Leddene og pilene mellom dem kommer fra innholdet. Layouten sier bare hvor hvert ledd står.
 */
export const CascadeLayout = z.strictObject({
  /** Trinnene (reaksjons-id-er) kaskaden ender i. Reguleringene deres tegnes. */
  steps: z.array(Id).min(1),
  /** LOKAL plassering av midten på hvert ledd (metabolitt-id → [x, y]). */
  nodes: z.record(Id, Pt),
  /**
   * Hvor langs hvert trinn pilene fra kaskaden ender (0 = ved substratet, 1 = ved
   * produktet). Nøkkelen er reaksjons-id-en (alle pilene inn til trinnet), eller
   * «ledd>reaksjon» for én pil. Utelatt = ved trinnummeret.
   */
  targets: z.record(z.string(), z.number().min(0).max(1)).default({}),
  /**
   * Knekkpunkter (LOKALE) på pilen fra et ledd til et trinn, som «ledd>reaksjon». Brukes
   * der pilen ellers ville gått gjennom et annet ledd.
   */
  via: z.record(z.string(), z.array(Pt)).default({}),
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
    .array(
      z.strictObject({
        node: NodeKey,
        at: Pt,
        label: Compass.default('E'),
        /** Skriv forkortelsen i stedet for navnet (som `short` på en node). */
        short: z.boolean().optional(),
        /** Finjustering av navnet (som `labelOffset` på en node). */
        labelOffset: Pt.optional(),
        /**
         * Bare disse trinnene (reaksjons-id-er) bruker kopien. Utelatt = alle trinnene i
         * veien som har stoffet. Brukes der veien har en kopi bare til ett trinn
         * (forgreningsenzymet), og de andre trinnene skal gå til selve stasjonen.
         */
        steps: z.array(Id).optional(),
        /**
         * Tegn strukturformelen ved kopien på innerste zoomnivå, plassert som for en node.
         * Uten feltet har en kopi ingen tegning: den står ved stasjonen kopien er av.
         * Brukes der et trinn går mellom to kopier (omgåelsene i glukoneogenesen), så
         * substrat og produkt kan sammenlignes der trinnet er tegnet.
         */
        structure: StructurePlacement.optional(),
      }),
    )
    .default([]),
  /**
   * Bruk også de stiplede kopiene til denne veien (vei-id) når trinnene i veien tegnes:
   * variantene av glukoneogenesen ender i de samme kopiene som glukoneogenesen selv.
   * Veiens egne kopier går foran.
   */
  ghostsFrom: Id.optional(),
  /**
   * Trinn i veien som en annen vei tegner (reaksjons-id-er): malatdehydrogenase i
   * malat-aspartat-skyttelen er trinn 8 i sitronsyresyklusen og tegnes bare der.
   */
  shared: z.array(Id).default([]),
  /**
   * Delte trinn (de står også under `shared`) som får den prikkede streken selv om bare
   * den ene enden er en av veiens kopier: den andre enden er da stasjonen selv. Malat i
   * cytosol er stasjonen til malat-aspartat-skyttelen, og glukoneogenesen går derfra til
   * sin egen kopi av oksaloacetat med skyttelens trinn baklengs.
   */
  sharedJoins: z.array(Id).default([]),
  /**
   * Prikket ledestrek fra et sted i veien til stasjonen der et produkt av veien står: QH₂
   * fra glyserol-3-fosfat-skyttelen til koenzym Q i elektrontransportkjeden, NADH fra
   * malat-aspartat-skyttelen til NADH ved kompleks I. Streken er ikke et trinn og kan
   * ikke velges: den viser bare hvor stoffet går videre.
   */
  leads: z
    .array(
      z.strictObject({
        /**
         * Der streken starter: en av veiens egne stiplede kopier (nodenøkkel), et delt
         * trinn (reaksjons-id, streken starter ved trinnummeret), eller et LOKALT punkt.
         */
        from: z.union([Pt, NodeKey]),
        /** Stasjonen streken fører til. Stoffet må være et produkt av et trinn i veien. */
        to: NodeKey,
        /**
         * Stoffet streken fører, når det ikke er stoffet på stasjonen: FADH₂ fra
         * β-oksidasjonen gir elektronene til koenzym Q, og streken går til stasjonen for QH₂.
         * Da er det dette stoffet (ikke stasjonens) som må dannes i veien, og som står på
         * streken.
         */
        carries: Id.optional(),
        /** Lokale knekkpunkter underveis. */
        via: z.array(Pt).default([]),
        /** Hjørneradius i knekkpunktene. Utelatt = 60. */
        corner: z.number().nonnegative().optional(),
        /** Skriv stoffets korte navn på streken (nivået «reaksjon»). */
        label: z.boolean().default(false),
        /** Hvor langs streken navnet står (0 = ved starten, 1 = ved stasjonen). */
        labelAt: z.number().min(0).max(1).default(0.5),
      }),
    )
    .default([]),
  /** Grå stubb fra en node til en annen (gjerne ubygget) vei. */
  ports: z
    .array(
      z.strictObject({
        from: NodeKey,
        toPathway: Id,
        at: Pt,
        label: Nb,
        /** Retningen stubben peker: `out` = ut fra noden til den andre veien, `in` = inn til noden. */
        dir: z.enum(['out', 'in']).default('out'),
        /**
         * Hvilken av veiens stiplede kopier av stoffet stubben går fra (0 = den første i
         * `ghosts`), når veien har flere. Utelatt = kopien nærmest enden av stubben.
         */
        copy: z.number().int().nonnegative().optional(),
      }),
    )
    .default([]),
  /**
   * Der veiens navn står på kartet i nivået «vei» (LOKAL posisjon, midten av teksten).
   * Utelatt = navnet står midt i ringen for en `cycle`-mal, og vises ellers ikke.
   */
  nameAt: Pt.optional(),
  /** Signalkaskaden som ender i trinn i veien, når den tegnes (se CascadeLayout). */
  cascade: CascadeLayout.optional(),
  /**
   * Forenklet strek for nivået «celle», SVG-path i VERDENSKOORDINATER. Utelatt = veiens egne
   * spor (de som ikke er delt med en annen vei). Brukes der sporene blir for urolige.
   */
  far: z.string().min(1).optional(),
  /** quiet = tynn og grå. return = stiplet returløp med pilspiss i enden. */
  farStyle: z.enum(['quiet', 'return']).optional(),
})

/* ---------- celletegningen (layout/cell.yaml) ---------- */

/** Membrangruppene i celletegningen. Én gruppe tegnes med ett felles omriss. */
export const MembraneGroup = z.enum([
  'plasma',
  'mito-outer',
  'mito-inner',
  'envelope',
  'er',
  'golgi',
  'vesicle',
  'lysosome',
  'peroxisome',
])

/** Zoomnivåene, grovest først. Samme navn som i src/map/lod.ts. */
const CellLod = z.enum(['far', 'mid', 'near', 'atom'])

/** Skjematiske membranproteiner. Formene står i src/cell/build.ts (GLYPHS). */
export const MembraneProteinKind = z.enum(['channel', 'porin', 'carrier', 'receptor', 'vatpase'])

/** Rommet et område skal ligge i (kontrolleres av tests/cell-art.test.ts). */
const CellRegion = z.enum(['cytosol', 'matrix', 'peroxisome'])

const CellArea = {
  rect: Rect,
  /** Rommet området ligger helt inne i. */
  in: CellRegion.optional(),
  /** Membrangruppene området går over. Alle andre membraner skal holde seg unna. */
  crosses: z.array(MembraneGroup).optional(),
}

/** Gruppen i «Skjul navn» et navn i tegningen skjules sammen med. */
const HideWith = z.enum(['enzymes'])

export const CellLabel = z
  .strictObject({
    /** Navnet. «\n» deler det i linjer som står samlet (linjeavstand i em) på alle nivåer. */
    text: Nb,
    /** Der navnet står. Utelatt bare med `snap: polysome`. */
    at: Pt.optional(),
    /** Omtrentlig sted for `snap: polysome`. */
    near: Pt.optional(),
    /** Pekestrek fra navnet til dette punktet. */
    to: Pt.optional(),
    /** organelle = organellnavn (fra «celle»), part = del av en organell, callout = forklaring. */
    kind: z.enum(['organelle', 'part', 'callout']),
    /** Groveste zoomnivå navnet vises på. */
    lod: CellLod,
    anchor: z.enum(['start', 'middle', 'end']).default('middle'),
    /** Skjules når hele cellen er svært liten (smal skjerm). */
    minor: z.boolean().default(false),
    /** Vises bare når hele cellen vises: fra nivået «vei» tar kompartmentnavnet over. */
    farOnly: z.boolean().default(false),
    /** Rommet navnet står i (fargen bak teksten). Utelatt = cytosol. */
    halo: z.enum(['extracellular', 'ims', 'matrix', 'nucleus']).optional(),
    /** Fest pekestreken til nærmeste pore/ribosom, eller navnet til nærmeste polysom. */
    snap: z.enum(['pore', 'ribosome', 'polysome']).optional(),
    /** Grader. */
    rotate: z.number().optional(),
    /** Navnet står på en mørk flate (nukleolus). */
    onDark: z.boolean().default(false),
    /**
     * Navnet er navnet på et enzym eller transportprotein. Det skjules sammen med
     * enzymnavnene («Skjul navn»), så tegningen ikke røper svaret.
     */
    hide: HideWith.optional(),
    /** Innføringen «I mikroskopet» et klikk på navnet åpner (id i content/histology.yaml). */
    opens: Id.optional(),
  })
  .refine((l) => l.at !== undefined || (l.snap === 'polysome' && l.near !== undefined), {
    message: 'oppgi at, eller near sammen med snap: polysome',
  })

/**
 * layout/cell.yaml: celletegningen som tall og navn. Formene regnes ut av src/cell/.
 * Alt er verdenskoordinater. Vinkler er grader med klokka fra øst.
 */
export const CellLayout = z.strictObject({
  /** Én membran = ett dobbelt lipidlag. */
  membrane: z.strictObject({
    /** Tykkelsen geometrien er lagt opp for (tegnes slik fra nivået «reaksjon»). */
    thickness: z.number().positive(),
    /** Tykkelsen lenger ute, i verdensenheter ... */
    thin: z.number().positive(),
    /** ... men aldri under så mange piksler. */
    minPx: z.number().positive(),
    /** Hoderadius. */
    head: z.number().positive(),
    /** Avstand mellom lipidene i ett blad. */
    spacing: z.number().positive(),
    /** Flisstørrelse for lipidlaget. */
    tile: z.number().positive(),
    /** Hvor mange ferdige fliser som holdes i minnet. */
    maxTiles: z.number().int().positive(),
  }),
  /** Kompartment-id (membran i content/compartments.yaml) → membrangruppen som tegner den. */
  compartments: z.record(Id, MembraneGroup).default({}),
  cell: z.strictObject({
    /** Plasmamembranen: lukket Catmull-Rom-kurve gjennom punktene. */
    outline: z.array(Pt).min(4),
    /** Omega-figurer: en vesikkel som har smeltet sammen med membranen. */
    exocytosis: z
      .array(
        z.strictObject({
          at: Pt,
          depth: z.number().positive(),
          neck: z.number().positive(),
          r: z.number().positive(),
        }),
      )
      .default([]),
  }),
  mitochondrion: z.strictObject({
    outer: z.array(Pt).min(4),
    inner: z.array(Pt).min(4),
    cristaHalfWidth: z.number().positive(),
    cristaNeck: z.number().positive(),
    cristae: z
      .array(
        z.strictObject({
          at: Pt,
          len: z.number().positive(),
          /** Grader fra rett opp (90 = mot øst). */
          tilt: z.number(),
          bend: z.number().default(0),
          sway: z.number().default(0),
          /** Halv bredde. Utelatt = cristaHalfWidth. */
          w: z.number().positive().optional(),
        }),
      )
      .default([]),
    mtDNA: z
      .strictObject({
        c: Pt,
        rx: z.number().positive(),
        ry: z.number().positive(),
        seed: z.number(),
      })
      .optional(),
  }),
  miniMitochondria: z
    .array(
      z.strictObject({
        c: Pt,
        rot: z.number().default(0),
        length: z.number().positive(),
        width: z.number().positive(),
        bend: z.number().default(0),
        cristae: z.number().int().nonnegative().default(4),
        /** Avstand mellom ytre og indre membran (senterlinjer). */
        gap: z.number().positive().default(40),
      }),
    )
    .default([]),
  nucleus: z.strictObject({
    c: Pt,
    rx: z.number().positive(),
    ry: z.number().positive(),
    rot: z.number().default(0),
    wobble: z.number().nonnegative().default(0),
    seed: z.number(),
    /** Halv avstand mellom de to kjernemembranene. */
    envelopeHalfWidth: z.number().positive(),
    pores: z.number().int().min(2),
    /** Åpningen i en pore, fra membran til membran. */
    poreGap: z.number().positive(),
    /** Løse klumper og tråder av kromatin inne i kjernen. 0 der veier står i stedet. */
    clumps: z.number().int().nonnegative().default(9),
    threads: z.number().int().nonnegative().default(10),
    /** `at` er relativt til c. */
    nucleolus: z.strictObject({
      at: Pt,
      rx: z.number().positive(),
      ry: z.number().positive(),
      seed: z.number(),
    }),
  }),
  er: z.strictObject({
    halfWidth: z.number().positive(),
    /** Ru ER som buer rundt kjernen. */
    sheets: z
      .array(
        z.strictObject({
          /** Avstand ut fra midten av kjernehylsteret. */
          offset: z.number(),
          from: z.number(),
          to: z.number(),
          /** Vinkelen der flaket er skjøtet til den ytre kjernemembranen. */
          attach: z.number().optional(),
          /** Punkter flaket fortsetter gjennom som glatt ER (uten ribosomer). */
          tail: z.array(Pt).optional(),
        }),
      )
      .default([]),
    /** Ru ER uavhengig av kjernen: cisterner langs egne senterlinjer, med ribosomer. */
    rough: z
      .array(
        z.strictObject({
          pts: z.array(Pt).min(2),
          /** Egen halv bredde, når cisternen trenger plass til stasjoner i lumen. */
          halfWidth: z.number().positive().optional(),
        }),
      )
      .default([]),
    smooth: z
      .strictObject({
        /** Greiner skjøtet inn i flak nummer `host`. */
        branches: z
          .array(
            z.strictObject({
              host: z.number().int().nonnegative(),
              pts: z.array(Pt).min(2),
              halfWidth: z.number().positive(),
            }),
          )
          .default([]),
        /** Tverrsnitt (ovaler). */
        profiles: z
          .array(z.strictObject({ c: Pt, rx: z.number().positive(), ry: z.number().positive() }))
          .default([]),
        /** Nettverk av rør: senterlinjer med halv bredde hw. */
        network: z
          .strictObject({
            blend: z.number().positive(),
            lines: z
              .array(
                z.strictObject({
                  hw: z.number().positive(),
                  pts: z.array(Pt).min(2),
                  /**
                   * Røret tegnes ikke i nivået «celle» på telefonen (navnetrinn 0), og det er
                   * ingen hindring for navnene der. Bare for et rør som står for seg selv.
                   */
                  hideOnPhone: z.literal(true).optional(),
                }),
              )
              .min(1),
          })
          .optional(),
      })
      .default({ branches: [], profiles: [] }),
  }),
  golgi: z
    .strictObject({
      c: Pt,
      /** Retning fra cis til trans. */
      axis: z.number(),
      curvature: z.number().positive(),
      pitch: z.number().positive(),
      halfWidth: z.number().positive(),
      rim: z.number().nonnegative(),
      cisternae: z.array(
        z.strictObject({
          halfLength: z.number().positive(),
          /** Åpning i cisternen, som andel av lengden. */
          gap: z.tuple([z.number(), z.number()]).optional(),
        }),
      ),
      /** [langs aksen fra midten, på tvers, radius] */
      vesicles: z.array(z.tuple([z.number(), z.number(), z.number().positive()])).default([]),
    })
    .optional(),
  /** Sekretoriske vesikler: [x, y, radius]. */
  vesicles: z.array(z.tuple([z.number(), z.number(), z.number().positive()])).default([]),
  lysosomes: z
    .array(z.strictObject({ c: Pt, r: z.number().positive(), seed: z.number() }))
    .default([]),
  peroxisomes: z
    .array(
      z.strictObject({
        c: Pt,
        rx: z.number().positive(),
        ry: z.number().positive(),
        seed: z.number(),
        wobble: z.number().nonnegative().default(0),
      }),
    )
    .default([]),
  centrosome: z
    .strictObject({ c: Pt, halo: z.number().positive(), microtubules: z.array(Pt).default([]) })
    .optional(),
  ribosomes: z
    .strictObject({
      free: z.number().int().nonnegative(),
      polysomes: z.number().int().nonnegative(),
      r: z.number().positive(),
      seed: z.number(),
      /** Luft rundt soner og reserverte områder. */
      clearance: z.number().nonnegative(),
    })
    .optional(),
  /** Membranproteiner. `near` festes til nærmeste punkt på membranen. */
  proteins: z
    .array(
      z.strictObject({
        membrane: MembraneGroup,
        near: Pt,
        kind: MembraneProteinKind,
        /** Stiplet plassholder som fjernes når veien som eier proteinet, er bygget. */
        placeholder: z.boolean().default(false),
        /** Navnet skjules sammen med enzymnavnene («Skjul navn»). */
        label: Nb.optional(),
        /** Groveste zoomnivå proteinet tegnes på. Utelatt: «vei» for plassholdere, ellers «reaksjon». */
        lod: z.enum(['mid', 'near']).optional(),
      }),
    )
    .default([]),
  /** Målestreker tvers over en membran (bare på innerste nivå). */
  scaleMarks: z.array(z.strictObject({ membrane: MembraneGroup, near: Pt })).default([]),
  /**
   * Områder masterplanen har holdt av uten id. Ingen organell får ligge her. Tegnes som
   * svakt stiplede rammer med navnet i, i nivået «celle».
   */
  reserved: z.array(z.strictObject({ name: Nb, ...CellArea })).default([]),
  /** Ekstra områder som holdes fri for frie ribosomer. */
  quiet: z.array(Rect).default([]),
  /**
   * Forslag til nye soner på organellene (flyttes til world.yaml når veiene får id).
   * Med `name` tegnes forslaget som en prikket ramme merket «(forslag)» i nivået «celle».
   */
  proposedZones: z
    .array(
      z.strictObject({
        id: Id,
        name: Nb.optional(),
        /** Der navnet står. Utelatt = midt i området. */
        labelAt: Pt.optional(),
        /** Navnet er et enzymnavn og skjules sammen med enzymnavnene. */
        hide: HideWith.optional(),
        ...CellArea,
      }),
    )
    .default([]),
  labels: z.array(CellLabel).default([]),
  /**
   * Tilleggsfakta (id-er i content/facts.yaml) som vises sammen med tegningen. Selve
   * teksten og tallene ligger i innholdet, med status, og ikke i layouten eller grensesnittet.
   */
  facts: z
    .strictObject({
      /** Linjen øverst i tegnforklaringens del om cellen: hele tegningen er et tillegg. */
      intro: Id.optional(),
      /** Tallet ved målestrekene på lipidlaget. */
      scale: Id.optional(),
      /** Forklaringen til membranen på nivåene «reaksjon» og «atom». */
      levels: z.strictObject({ near: Id.optional(), atom: Id.optional() }).default({}),
      /** Forklaringen ved tegnene for ribosom og kjernepore. */
      keys: z.strictObject({ ribosome: Id.optional(), pore: Id.optional() }).default({}),
      /** Avsnittene under tegnene. */
      notes: z.array(Id).default([]),
      /** Listen «Virkelige størrelser». */
      sizes: z.array(Id).default([]),
    })
    .default({ levels: {}, keys: {}, notes: [], sizes: [] }),
})

/* ---------- tilleggsfakta (content/facts.yaml) ---------- */

/**
 * Et enkelt tall eller en opplysning som grensesnittet viser (tegnforklaringen, målestreken
 * på kartet). `lecture: false` betyr at opplysningen ikke står i forelesningene, og vises
 * da merket «Ikke fra forelesning».
 */
export const Fact = z
  .strictObject({
    id: Id,
    /** Hva opplysningen gjelder, f.eks. «tykkelsen på et dobbelt lipidlag». Vises som ledetekst. */
    about: Nb,
    /** Et tall: verdien slik den vises, med enhet («ca. 5 nm»). */
    value: Nb.optional(),
    /** En opplysning som ikke er et tall: én eller flere hele setninger. */
    text: Nb.optional(),
    /** Står opplysningen i forelesningene? */
    lecture: z.boolean(),
    note: Nb.optional(),
    review: ReviewOrDraft,
  })
  .refine((f) => (f.value === undefined) !== (f.text === undefined), {
    message: 'oppgi enten value (et tall med enhet) eller text (en setning), ikke begge',
    path: ['value'],
  })
  .refine((f) => !f.lecture || f.review.sources.length > 0, {
    message: 'lecture: true krever minst én forelesning som kilde (review.sources)',
    path: ['review', 'sources'],
  })
  .refine((f) => f.lecture || f.note !== undefined || f.review.note !== undefined, {
    message:
      'lecture: false krever et notat (note eller review.note) som sier hvor opplysningen kommer fra',
    path: ['note'],
  })

/* ---------- typer ---------- */

export type Id = z.infer<typeof Id>
export type Name = z.infer<typeof Name>
export type SourceRef = z.infer<typeof SourceRef>
export type Review = z.infer<typeof Review>
export type Source = z.infer<typeof Source>
export type Compartment = z.infer<typeof Compartment>
export type Histology = z.infer<typeof Histology>
export type HistologyFigureName = (typeof HISTOLOGY_FIGURES)[number]
export type SectionFigureName = (typeof SECTION_FIGURES)[number]
export type Metabolite = z.infer<typeof Metabolite>
export type Cofactor = z.infer<typeof Cofactor>
export type Subunit = z.infer<typeof Subunit>
export type Isozyme = z.infer<typeof Isozyme>
export type Enzyme = z.infer<typeof Enzyme>
export type EnzymeForm = z.infer<typeof EnzymeForm>
export type Regulation = z.infer<typeof Regulation>
export type Participant = z.infer<typeof Participant>
export type ReactionFlag = z.infer<typeof ReactionFlag>
export type StructureChange = z.infer<typeof StructureChange>
export type Reaction = z.infer<typeof Reaction>
export type Step = z.infer<typeof Step>
export type PathwayStatus = z.infer<typeof PathwayStatus>
export type PathwayTopology = z.infer<typeof PathwayTopology>
export type Pathway = z.infer<typeof Pathway>
export type PathwayModuleWeeks = z.infer<typeof PathwayModuleWeeks>
export type ModuleWeek = z.infer<typeof ModuleWeek>
export type Pt = z.infer<typeof Pt>
export type Rect = z.infer<typeof Rect>
export type Compass = z.infer<typeof Compass>
export type NodeKey = z.infer<typeof NodeKey>
export type CompartmentShape = z.infer<typeof CompartmentShape>
export type WorldLayout = z.infer<typeof WorldLayout>
export type RouteFamily = z.infer<typeof RouteFamily>
/** Én familie under `families` i layout/world.yaml: navnet, bokstaven og formen i tegnet. */
export type FamilyInfo = NonNullable<NonNullable<WorldLayout['families']>[RouteFamily]>
export type RouteRank = z.infer<typeof RouteRank>
export type NameTier = z.infer<typeof NameTier>
export type RouteName = z.infer<typeof RouteName>
export type RouteHint = z.infer<typeof RouteHint>
export type LayoutTemplate = z.infer<typeof LayoutTemplate>
export type StructurePlacement = z.infer<typeof StructurePlacement>
export type NodeLayout = z.infer<typeof NodeLayout>
export type EdgeLayout = z.infer<typeof EdgeLayout>
export type CascadeLayout = z.infer<typeof CascadeLayout>
export type EdgeProtein = z.infer<typeof EdgeProtein>
export type ProteinGlyph = z.infer<typeof ProteinGlyph>
export type PathwayLayout = z.infer<typeof PathwayLayout>
export type MembraneGroup = z.infer<typeof MembraneGroup>
export type MembraneProteinKind = z.infer<typeof MembraneProteinKind>
export type CellLabel = z.infer<typeof CellLabel>
export type CellLayout = z.infer<typeof CellLayout>
export type Fact = z.infer<typeof Fact>

export type Direction = Step['dir']

/** Typene som har egen id og egen fil(gruppe) under content/. */
export const ENTITY_KINDS = [
  'source',
  'compartment',
  'metabolite',
  'enzyme',
  'reaction',
  'pathway',
  'histology',
] as const
export type EntityKind = (typeof ENTITY_KINDS)[number]
