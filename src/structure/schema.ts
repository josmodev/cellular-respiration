// Skjema for strukturformler (structures/<metabolitt-id>.yaml).
//
// Én fil per metabolitt. Filen beskriver tegningen atom for atom, slik at den både kan
// tegnes (geometry.ts) og kontrolleres maskinelt mot PubChem (tests/structures.test.ts):
// summeformel, ladning, bindinger og stereokjemi regnes ut fra akkurat de atomene som
// tegnes. Det finnes derfor ingen egne felt for formel, ladning eller InChI her.
//
// Koordinater: x mot høyre, y nedover (som SVG). Enheten er én bindingslengde.
//
// Hydrogen: H på karbon skrives ikke, det regnes ut fra valensen (chem.ts) og tegnes
// som del av etiketten («CH₂», «CH₃») når karbonet har `show: true`. H på O regnes ut
// på samme måte («OH»). Et H som læreboka tegner med egen strek (H–C–OH i en
// Fischer-projeksjon, aldehyd-H) er et eget atom med `el: H`.
//
// Stereokjemi står ikke i egne felt. Den følger av projeksjonen:
//   haworth  ringen ligger vannrett og ses skrått forfra; nedre kant er nærmest.
//            Substituenter tegnes rett opp eller rett ned fra ringatomet.
//   fischer  karbonkjeden står loddrett; vannrette bindinger peker mot leseren,
//            loddrette bort fra leseren.
//   skeletal vanlig strekformel; stereo angis med `stereo: wedge | hash` på bindingen.
// Testene løfter tegningen til 3D etter disse reglene og sammenligner med PubChem,
// så en OH som tegnes på feil side gir rød test.
import { z } from 'zod'

/** Samme mønster som id-ene i content/ (kebab-case ASCII). */
const MetaboliteId = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'id må være kebab-case ASCII, lik metabolittens id')

/** Atom-id innenfor én fil, f.eks. `C1`, `O6`, `P6`, `O6a`, `H2`. */
const AtomId = z
  .string()
  .regex(/^[A-Z][A-Za-z0-9]*$/, 'atom-id må begynne med stor bokstav, f.eks. "C1" eller "O6a"')

/**
 * Merkelapp for utheving. Kebab-case, f.eks. `c6`, `hydroxyl`, `phosphate-6`, `carbonyl`.
 * Ordforrådet som brukes i glykolysen:
 *
 *   c1 … c6                karbonet med det nummeret (molekylets egen nummerering, `label`)
 *   h1 … h6                H som er tegnet som eget atom på karbon n
 *   o1 … o6                oksygenet som sitter på karbon n (uansett om det er OH, =O eller
 *                          bærer fosfat). Ringoksygenet hører til det høyest nummererte
 *                          av de to karbonene (o5).
 *   hydroxyl               oksygen i en OH-gruppe
 *   carbonyl               C og O i aldehyd eller keton (også bindingen C=O)
 *   carboxylate            C og begge O i –COO⁻ (også de to bindingene)
 *   acyl                   C og O i C=O-gruppen i et acylfosfat (C1 i 1,3-bisfosfoglyserat)
 *   anomeric               halvacetal-karbonet i ringen og OH-gruppen på det
 *   ring-oxygen            oksygenet i ringen
 *
 * Oksygenet som binder en fosfatgruppe til karbon har nøyaktig én av disse tre, etter
 * hva slags binding det er. Skillet er grunnen til at 1,3-bisfosfoglyserat og
 * fosfoenolpyruvat kan gi fosfatgruppen videre til ADP, mens en vanlig fosfoester ikke kan:
 *   ester                  fosfoester: fosfat på et vanlig (mettet) karbon
 *   acyl-phosphate         acylfosfat (blandet anhydrid): fosfat på karbonylkarbonet;
 *                          også bindingen fra karbonet til dette oksygenet
 *   enol-phosphate         enolfosfat: fosfat på et karbon med C=C (fosfoenolpyruvat)
 *
 *   phosphate              P og de tre ytre O i en fosfatgruppe
 *   phosphate-1 … -6       fosfatgruppen på karbon n (også på bindingen O–P)
 *   enol                   dobbeltbindingen C=C i fosfoenolpyruvat
 *   methyl                 CH₃
 *
 * tests/structures.test.ts regner ut taggene fra strukturen og krever at filene har
 * nøyaktig dem, så en ny tagg må inn både her og der.
 *
 * Ordforrådet for sitronsyresyklusen, kofaktorene og koenzymene (kontrolleres av
 * tests/structures-more.test.ts):
 *
 *   carboxylate, hydroxyl, carbonyl, methyl   som over (regnes ut fra strukturen)
 *   thioester              C, O og S i tioesteren (acetyl-CoA, succinyl-CoA), og bindingene
 *   thiol                  S i en SH-gruppe (CoA-SH, dihydrolipoamid)
 *   disulfide              de to S i lipoamid, og bindingen S–S
 *   amino                  N i en aminogruppe (–NH₃⁺ i aminosyrene)
 *   phosphate              P og de ytre (ikke-brodannende) O, som over
 *   phosphate-alpha/-beta/-gamma   fosfatgruppene i et nukleotid, regnet fra ribosen
 *   anhydride              oksygenet mellom to P (fosfoanhydridbinding) og de to bindingene
 *   ester                  oksygenet som binder en fosfatgruppe til karbon, som over
 *   leaves-as-co2          karboksylgruppen som forlater molekylet som CO₂ i neste trinn
 *                          (isositrat, α-ketoglutarat). Også C1 i pyruvat, der det gjelder
 *                          PDH-komplekset og ikke veiene til laktat, alanin og oksaloacetat:
 *                          uthev den bare i det trinnet
 *   oxidised               atomene som oksideres i neste trinn (C og O i CHOH, eller de to
 *                          CH₂ i succinat)
 *   trans / cis            dobbeltbindingen i fumarat / cis-akonitat
 *   pro-s-arm, pro-r-arm   de to CH₂–COO⁻-armene i sitrat (pro-S-armen kommer fra acetyl-CoA)
 *   acetyl, succinyl       acylgruppen som bæres av CoA
 *   hydride                C4 i nikotinamidringen (der hydridionet lander), og H-en i NADH
 *   n1, n5, n10            nitrogenene i flavinringen (N1 og N5 tar opp H i FADH₂)
 *   reactive-carbon        C2 i tiazoliumringen i TPP; karboksyleringsstedet N1 i biotin
 *                          heter `carboxylation-site`
 *   nicotinamide, isoalloxazine, adenine, guanine, ribose, ribitol, thiazolium, pyrimidine,
 *   pantothenate, cysteamine, dithiolane, ureido, thiophane   delene av de store molekylene
 *
 * Ordforrådet for pentosefosfatveien (også kontrollert av tests/structures-more.test.ts).
 * Sukkerfosfatene bruker c1 …, h1 …, o1 …, hydroxyl, carbonyl, carboxylate, ester,
 * anomeric, ring-oxygen, phosphate og phosphate-4 … -7 som i glykolysen, og i tillegg:
 *
 *   lactone                den sykliske esteren i 6-fosfoglukonolakton: C1, karbonyl-O og
 *                          ringoksygenet, og de to bindingene fra C1 til dem. Bindingen
 *                          C1–ringoksygen er den laktonase spalter
 *   leaves-as-co2          som over: C1 (karboksylatgruppen) i 6-fosfoglukonat, som går som CO₂
 *                          i 6-fosfoglukonat-dehydrogenase-trinnet. Uthev den bare der
 *   oxidised               som over: C3 med H og OH i 6-fosfoglukonat (blir ketogruppen på C2
 *                          i ribulose-5-fosfat)
 *   epimerised             C3 med H og OH i ribulose-5-fosfat og xylulose-5-fosfat: stereosenteret
 *                          epimerasen snur, og det eneste som skiller de to tegningene
 *   two-carbon-unit        tokarbonenheten transketolase flytter (C1 og C2 med sine O, og
 *                          bindingene mellom dem): i giveren xylulose-5-fosfat og i produktet
 *                          sedoheptulose-7-fosfat. Bindingen som brytes (C2–C3) er ikke merket
 *   three-carbon-unit      trekarbonenheten transaldolase flytter (C1–C3 med O og H på C3, og
 *                          bindingene mellom dem) i sedoheptulose-7-fosfat
 * Fruktose-6-fosfat mottar begge enhetene, men er tegnet som ring i glykolysen og har ikke
 * disse taggene.
 *
 * Glutation (GSH og GSSG): carboxylate, amino, thiol og disulfide som over, og
 *   glutamate, cysteine, glycine   de tre aminosyrerestene i tripeptidet
 *   peptide-bond           C og N i de to amidbindingene, og bindingen mellom dem
 *
 * Ordforrådet for moduluke 15 (aminosyrer og ureasyklus, lipidsyntese, kolesterol; også
 * kontrollert av tests/structures-more.test.ts). carboxylate, amino, hydroxyl, carbonyl,
 * methyl, thioester, ester, anhydride, phosphate, phosphate-alpha/-beta, c1 …, o1 …, n2, n5
 * og h2 brukes som over, og i tillegg:
 *
 *   alpha-amino            N i α-aminogruppen (på C2) i en aminosyre: gruppen som flyttes i
 *                          en transaminering. `amino` alene treffer også sidekjeden i ornitin
 *   alpha-carbon           C2 i en aminosyre. I α-ketosyren den dannes av heter C2 `carbonyl`
 *   side-chain-amino       N i aminogruppen ytterst i sidekjeden i ornitin (på C5)
 *   amide, amide-nitrogen  C, O og N i amidet i sidekjeden i glutamin (med bindingene); N alene
 *   carbamoyl              H₂N–C(=O)– i karbamylfosfat og citrullin: C, O, N og bindingene
 *   guanidino              karbonet og de tre nitrogenene i arginin og argininosuksinat
 *   urea-carbon            karbonet som blir karbonet i urea, fra HCO₃⁻ og karbamylfosfat
 *                          til urea
 *   urea-n-ammonia         nitrogenet i urea som kommer fra fritt NH₄⁺, fra ammonium og
 *                          karbamylfosfat til urea
 *   urea-n-aspartate       nitrogenet i urea som kommer fra aminogruppen i aspartat: på
 *                          aspartat, og fra argininosuksinat og utover
 *                          De tre står også på kildene (ammonium, aspartat, bikarbonat) og
 *                          gjelder der bare ureasyklusen, slik `leaves-as-co2` på pyruvat
 *                          bare gjelder PDH-komplekset
 *   becomes-urea           i arginin: karbonet og de to ytterste nitrogenene, og bindingen til
 *                          N5 som arginase spalter
 *   fumarate-skeleton      i argininosuksinat: de fire karbonene fra aspartat (med O og H),
 *                          som argininosuksinatlyase spalter av som fumarat
 *   acyl-phosphate         som i glykolysen: oksygenet mellom karbonylkarbonet og fosfor i
 *                          karbamylfosfat, og bindingen C–O (oksygenet har ikke `ester`)
 *   pyridine, aldehyde     ringen i pyridoksalfosfat, og aldehydgruppen (C, O, H) som binder
 *                          aminogruppen; phosphate-5 er fosfatgruppen på C5′
 *   malonyl, hmg,          acylgruppen som bæres av CoA (som acetyl og succinyl)
 *   acetoacetyl
 *   added-carboxyl         karboksylgruppen acetyl-CoA-karboksylase setter på i malonyl-CoA
 *                          (og som går som CO₂ igjen i fettsyresyntasen), med bindingen
 *   reduced-carbon         karbonet HMG-CoA-reduktase reduserer, med sitt O: tioester-karbonet
 *                          i HMG-CoA og CH₂OH (C5) i mevalonat
 *   isoprene-unit          de fem karbonene i isopentenylpyrofosfat og dimetylallylpyrofosfat
 *   isoprene-1 … -6        isoprenenhetene i geranyl- og farnesylpyrofosfat (2 og 3) og de seks
 *                          i skvalen, talt fra enden uten difosfat; tail-to-tail er bindingen
 *                          C12–C13 mellom de to farnesylhalvdelene (lærebøkene kaller
 *                          koblingen «hale mot hale» eller «hode mot hode»)
 *   ring-a … ring-d        de fire ringene i kolesterol (atomene på en sammenføyning hører
 *                          til begge ringene); steroid-nucleus er C1–C17, side-chain C20–C27
 *   delta-5                dobbeltbindingen C5=C6 i kolesterol og 7α-hydroksykolesterol
 *                          (lanosterol har ringtaggene, men ikke delta-5)
 * 3-OH i kolesterol utheves med `o3` (eller `hydroxyl`, som bare finnes der). OH-gruppen
 * kolesterol-7α-hydroksylase setter på, utheves med `o7` (O7 og bindingen C7–O7).
 *
 * Generiske lipider og fettsyrer (moduluke 15): kjeden er plassholderen R (`el: R`, se
 * ELEMENTS), som alltid tegnes som boks («R₁», «R», «ACP»). Glyserolipidene har ryggraden fra
 * glyserol-3-fosfat (c1 …, o1 …, h2 som der), og i tillegg:
 *
 *   acyl-1, acyl-2, acyl-3 acylgruppen på oksygenet på C1, C2 eller C3 i glyserol: karbonyl-
 *                          karbonet, =O og R, bindingene mellom dem og esterbindingen O–C.
 *                          Også på boksen («R₁»), så den lyser med
 *   head-group             hodegruppen i fosfatidylserin, -etanolamin og -kolin (atomene fra
 *                          serin, med bro-oksygenet til fosfatet, og metylgruppene i kolin)
 *   fatty-acyl             R–C(=O)– i acyl-CoA, acyl-ACP og kolesterolester: karbonylkarbonet,
 *                          =O og R (i kolesterolesteren også bindingene og esterbindingen O3–C)
 *   cytosine               cytosinringen i CTP, CMP og CDP-diacylglyserol
 *   phosphate-alpha/-beta  i CDP-diacylglyserol: α er fosfatet fra CTP (på ribosen), β fosfatet
 *                          fra fosfatidat
 */
const Tag = z.string().regex(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/, 'tag må være kebab-case')

/**
 * Grunnstoffene, pluss plassholderen `R`: en generisk gruppe (fettsyrekjeden R₁, R₂, R₃ i
 * lipidene, proteinet ACP) som ikke er et bestemt atom. R har alltid én binding, står alene i
 * en forkortelse med `level: 0` og tegnes derfor alltid som boks («R₁», «ACP»). En struktur
 * med R kan ikke skrives som molfil (molfile.ts), og kontrolleres ikke mot PubChem.
 */
export const ELEMENTS = ['C', 'H', 'O', 'P', 'N', 'S', 'R'] as const
export const Element = z.enum(ELEMENTS)
export type Element = z.infer<typeof Element>

export const Atom = z.strictObject({
  id: AtomId,
  el: Element,
  x: z.number(),
  y: z.number(),
  /** Formell ladning. Utelatt = 0. */
  charge: z.number().int().min(-2).max(2).default(0),
  /** Karbonnummer i molekylets egen nummerering, vises når `showNumbers` er på: «1» … «6». */
  label: z
    .string()
    .regex(/^[1-9][0-9]?'?$/, 'label er et karbonnummer, f.eks. "1"')
    .optional(),
  /**
   * Opphav: nummeret karbonet har i heksosen (glukose og fruktose nummereres likt), for
   * å kunne følge karbonene gjennom aldolase-trinnet. Vises i stedet for `label` med
   * `numbering: 'origin'`, i parentes når det er et annet tall enn `label`, slik
   * lærebøkene skriver «(4)» på C1 i glyseraldehyd-3-fosfat. Settes bare der opphavet
   * er entydig: heksosene, dihydroksyacetonfosfat (1–3) og glyseraldehyd-3-fosfat slik det
   * kommer fra aldolase (4–6). Senere stoffer kan stamme fra begge halvdeler og har det ikke.
   */
  origin: z
    .string()
    .regex(/^[1-9]$/, 'origin er et karbonnummer i heksosen, "1" … "6"')
    .optional(),
  /** Plassering av nummeret relativt til atomet [dx, dy]. Utelatt = velges automatisk. */
  labelOffset: z.tuple([z.number(), z.number()]).optional(),
  /**
   * Bare for karbon: tegn bokstaven («C», «CH₂», «CH₃»). Utelatt = hjørne uten bokstav,
   * som i en ring. Andre grunnstoffer tegnes alltid med bokstav.
   */
  show: z.boolean().default(false),
  /**
   * Hvilken side H-ene skrives på («HO» / «OH», «H₂C» / «CH₂»). Utelatt = velges automatisk
   * (venstre eller høyre). `up` og `down` setter H-en over eller under bokstaven, slik
   * N–H tegnes øverst eller nederst i en ring.
   */
  hSide: z.enum(['left', 'right', 'up', 'down']).optional(),
  tags: z.array(Tag).default([]),
})
export type Atom = z.infer<typeof Atom>

export const Bond = z.strictObject({
  a: AtomId,
  b: AtomId,
  order: z.union([z.literal(1), z.literal(2)]).default(1),
  /**
   * Ekte stereobinding (bare i `projection: skeletal`): kile (wedge) eller stiplet (hash),
   * med den smale enden ved `a`.
   */
  stereo: z.enum(['wedge', 'hash']).optional(),
  /**
   * Perspektivstrek i en Haworth-ring (bare tegning, ingen kjemisk betydning):
   * `bold` = tykk forkant, `wedge` = kile som er smal ved `a` og tykk ved `b`.
   */
  perspective: z.enum(['bold', 'wedge']).optional(),
  tags: z.array(Tag).default([]),
})
export type Bond = z.infer<typeof Bond>

/**
 * En gruppe som kan tegnes fullt ut eller forkortet. Foreløpig bare fosfat.
 *
 * Alle atomene i gruppen finnes i `atoms` med ladninger, slik at formel og InChI blir
 * eksakte. `anchor` er oksygenet som binder gruppen til resten av molekylet (ester-O).
 * `atoms` er P først, deretter de tre ytre oksygenene. Forkortet tegnes anchor + gruppe
 * som «OPO₃²⁻», eller som O–Ⓟ.
 */
export const Group = z.strictObject({
  id: z.string().regex(/^[a-z][a-z0-9]*$/, 'gruppe-id skrives med små bokstaver, f.eks. "p6"'),
  kind: z.literal('phosphate'),
  anchor: AtomId,
  atoms: z.array(AtomId).length(4),
})
export type Group = z.infer<typeof Group>

/**
 * En del av et stort molekyl som kan slås sammen til en boks med navn («adenosin», «CoA»,
 * «ADP-ribose»), slik at det som skjer i reaksjonen (tioesteren, nikotinamidringen, de
 * ytterste fosfatgruppene) kan vises stort på kartet mens hele molekylet vises i panelet.
 *
 * Alle atomene finnes fortsatt i `atoms` og `bonds`: formel, ladning og InChI regnes alltid
 * ut av hele molekylet. Forkortelsen styrer bare tegningen.
 *
 * `atoms` er atomene som skjules. Nøyaktig én binding skal gå fra disse til resten av
 * molekylet; boksen henger i den bindingen. `level` sier når delen slås sammen:
 *   0  alltid, også når resten av molekylet tegnes helt ut. Bare for plassholderen `R`:
 *      forkortelsen har nøyaktig ett atom, og det er et R-atom («R₁», «ACP»)
 *   1  ved første forkortingsnivå (`abbreviation: 1`), og også ved nivå 2
 *   2  bare ved det mest forkortede nivået (`abbreviation: 2`)
 * Forkortelser kan ligge inni hverandre (adenin i adenosin i ADP-ribose); da vinner den ytterste.
 */
export const Abbreviation = z.strictObject({
  id: z
    .string()
    .regex(
      /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/,
      'forkortelsens id skrives i kebab-case, f.eks. "adenosine"',
    ),
  /** Teksten i boksen, f.eks. «adenosin» eller «CoA». */
  label: z.string().min(1).max(28),
  level: z.union([z.literal(0), z.literal(1), z.literal(2)]),
  atoms: z.array(AtomId).min(1),
  /** Midten av boksen [x, y]. Utelatt = i forlengelsen av bindingen boksen henger i. */
  at: z.tuple([z.number(), z.number()]).optional(),
  tags: z.array(Tag).default([]),
})
export type Abbreviation = z.infer<typeof Abbreviation>

export const Projection = z.enum(['haworth', 'fischer', 'skeletal'])
export type Projection = z.infer<typeof Projection>

/** Samme form som `review` i content/, uten kildeliste. Bare studenten setter `checked`. */
const Review = z
  .strictObject({
    status: z.enum(['draft', 'checked']),
    note: z.string().min(1).optional(),
  })
  .default({ status: 'draft' })

export const Structure = z
  .strictObject({
    /** Metabolittens id i content/metabolites.yaml. Filen heter `<id>.yaml`. */
    id: MetaboliteId,
    projection: Projection,
    /** Hva som er tegnet, på norsk: «α-D-glukopyranose (Haworth-projeksjon)». */
    drawnAs: z.string().min(1),
    /**
     * Kommentar til tegnevalget, f.eks. avvik mellom forelesning og lærebok. Skal vises
     * sammen med tegningen (i detaljvisningen), ikke bare ligge i filen: for sukkerne er
     * det her det står at den tegnede anomeren er ett av flere valg.
     */
    note: z.string().min(1).optional(),
    review: Review,
    /**
     * Andre id-er som skal gi samme tegning (getStructure), f.eks. `coa` for `coenzyme-a`.
     * For metabolitter som har fått en annen id i content/ enn filen her.
     */
    aliases: z.array(MetaboliteId).default([]),
    atoms: z.array(Atom).min(1),
    bonds: z.array(Bond).default([]),
    groups: z.array(Group).default([]),
    /**
     * Bare i `projection: skeletal`: ringer som er tegnet som Haworth-ringer midt i en
     * strekformel (ribosen i nukleotidene). Ringatomene står i rekkefølge rundt ringen.
     * Ringen ses skrått ovenfra med nedre kant nærmest, og en substituent som er tegnet
     * høyere enn ringatomet (mindre y) står over ringplanet, en som er tegnet lavere står
     * under. Bindingene i ringen kan ha `perspective`.
     */
    haworthRings: z.array(z.array(AtomId).min(5).max(6)).default([]),
    /**
     * Bare i `projection: skeletal`: karboner som er tegnet som Fischer-kryss midt i en
     * strekformel (ribitolkjeden i FAD): vannrette bindinger peker mot leseren.
     */
    fischerCentres: z.array(AtomId).default([]),
    abbreviations: z.array(Abbreviation).default([]),
    /**
     * Den andre formen i et par som veksler frem og tilbake (NAD⁺ og NADH, ATP og ADP,
     * lipoamid og dihydrolipoamid). Detaljpanelet tegner da de to ved siden av hverandre:
     * `atom` er atomet som står i samme punkt i begge tegningene, og `highlight` er taggene
     * i denne filen som merker det som skiller formen fra partneren (tom liste når
     * forskjellen er at noe mangler her, som γ-fosfatet i ADP). Partneren må peke tilbake.
     */
    pair: z
      .strictObject({
        with: MetaboliteId,
        atom: AtomId,
        highlight: z.array(Tag).default([]),
      })
      .optional(),
  })
  .superRefine((s, ctx) => {
    const ids = new Set<string>()
    s.atoms.forEach((atom, i) => {
      if (ids.has(atom.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['atoms', i, 'id'],
          message: `atom-id «${atom.id}» er brukt to ganger`,
        })
      }
      ids.add(atom.id)
      if (atom.el === 'R') {
        for (const field of ['label', 'labelOffset', 'hSide'] as const) {
          if (atom[field] === undefined) continue
          ctx.addIssue({
            code: 'custom',
            path: ['atoms', i, field],
            message: `${field} brukes ikke på plassholderen R (den tegnes som boks)`,
          })
        }
        if (atom.charge !== 0 || atom.show) {
          ctx.addIssue({
            code: 'custom',
            path: ['atoms', i],
            message: 'plassholderen R har ikke ladning og ikke show',
          })
        }
      }
      if (atom.origin && atom.el !== 'C') {
        ctx.addIssue({
          code: 'custom',
          path: ['atoms', i, 'origin'],
          message: 'origin settes bare på karbon',
        })
      }
    })

    const seen = new Set<string>()
    s.bonds.forEach((bond, i) => {
      for (const end of ['a', 'b'] as const) {
        if (!ids.has(bond[end])) {
          ctx.addIssue({
            code: 'custom',
            path: ['bonds', i, end],
            message: `binding viser til ukjent atom «${bond[end]}»`,
          })
        }
      }
      if (bond.a === bond.b) {
        ctx.addIssue({
          code: 'custom',
          path: ['bonds', i],
          message: `binding fra «${bond.a}» til seg selv`,
        })
      }
      const key = [bond.a, bond.b].sort().join('|')
      if (seen.has(key)) {
        ctx.addIssue({
          code: 'custom',
          path: ['bonds', i],
          message: `bindingen ${bond.a}–${bond.b} står to ganger`,
        })
      }
      seen.add(key)
      if (bond.stereo && bond.perspective) {
        ctx.addIssue({
          code: 'custom',
          path: ['bonds', i],
          message: 'en binding kan ikke ha både stereo og perspective',
        })
      }
      if (bond.stereo && s.projection !== 'skeletal') {
        ctx.addIssue({
          code: 'custom',
          path: ['bonds', i, 'stereo'],
          message: `stereo-kiler brukes bare i projection: skeletal (her følger stereo av ${s.projection}-projeksjonen)`,
        })
      }
      if (
        bond.perspective &&
        s.projection !== 'haworth' &&
        !s.haworthRings.some((ring) => ring.includes(bond.a) && ring.includes(bond.b))
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['bonds', i, 'perspective'],
          message: 'perspective brukes bare i projection: haworth eller i en ring i haworthRings',
        })
      }
    })

    const grouped = new Set<string>()
    const groupIds = new Set<string>()
    s.groups.forEach((group, i) => {
      if (groupIds.has(group.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['groups', i, 'id'],
          message: `gruppe-id «${group.id}» er brukt to ganger`,
        })
      }
      groupIds.add(group.id)
      for (const id of [group.anchor, ...group.atoms]) {
        if (!ids.has(id)) {
          ctx.addIssue({
            code: 'custom',
            path: ['groups', i],
            message: `gruppen viser til ukjent atom «${id}»`,
          })
        }
      }
      for (const id of group.atoms) {
        if (grouped.has(id)) {
          ctx.addIssue({
            code: 'custom',
            path: ['groups', i, 'atoms'],
            message: `atom «${id}» står i to grupper`,
          })
        }
        grouped.add(id)
      }
      if (group.atoms.includes(group.anchor)) {
        ctx.addIssue({
          code: 'custom',
          path: ['groups', i, 'anchor'],
          message: 'anchor er ester-oksygenet og skal ikke stå i atoms',
        })
      }
    })

    if (s.projection !== 'skeletal' && (s.haworthRings.length > 0 || s.fischerCentres.length > 0)) {
      ctx.addIssue({
        code: 'custom',
        path: [s.haworthRings.length > 0 ? 'haworthRings' : 'fischerCentres'],
        message: 'haworthRings og fischerCentres brukes bare i projection: skeletal',
      })
    }
    const bonded = (a: string, b: string) => seen.has([a, b].sort().join('|'))
    s.haworthRings.forEach((ring, i) => {
      ring.forEach((id, j) => {
        if (!ids.has(id)) {
          ctx.addIssue({
            code: 'custom',
            path: ['haworthRings', i, j],
            message: `ringen viser til ukjent atom «${id}»`,
          })
        } else if (!bonded(id, ring[(j + 1) % ring.length])) {
          ctx.addIssue({
            code: 'custom',
            path: ['haworthRings', i, j],
            message: `ringatomene skal stå i rekkefølge: ${id} er ikke bundet til ${ring[(j + 1) % ring.length]}`,
          })
        }
      })
    })
    s.fischerCentres.forEach((id, i) => {
      if (!ids.has(id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['fischerCentres', i],
          message: `fischerCentres viser til ukjent atom «${id}»`,
        })
      }
    })

    if (s.pair) {
      if (s.pair.with === s.id) {
        ctx.addIssue({
          code: 'custom',
          path: ['pair', 'with'],
          message: 'pair.with skal være den andre formen, ikke molekylet selv',
        })
      }
      if (!ids.has(s.pair.atom)) {
        ctx.addIssue({
          code: 'custom',
          path: ['pair', 'atom'],
          message: `pair.atom viser til ukjent atom «${s.pair.atom}»`,
        })
      }
      const tags = new Set([...s.atoms.flatMap((a) => a.tags), ...s.bonds.flatMap((b) => b.tags)])
      s.pair.highlight.forEach((tag, i) => {
        if (tags.has(tag)) return
        ctx.addIssue({
          code: 'custom',
          path: ['pair', 'highlight', i],
          message: `taggen «${tag}» finnes ikke på noe atom eller noen binding i denne filen`,
        })
      })
    }

    const abbreviationIds = new Set<string>()
    s.abbreviations.forEach((abbreviation, i) => {
      if (abbreviationIds.has(abbreviation.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['abbreviations', i, 'id'],
          message: `forkortelsen «${abbreviation.id}» står to ganger`,
        })
      }
      abbreviationIds.add(abbreviation.id)
      const inside = new Set(abbreviation.atoms)
      if (inside.size !== abbreviation.atoms.length) {
        ctx.addIssue({
          code: 'custom',
          path: ['abbreviations', i, 'atoms'],
          message: 'samme atom står to ganger i forkortelsen',
        })
      }
      for (const id of inside) {
        if (!ids.has(id)) {
          ctx.addIssue({
            code: 'custom',
            path: ['abbreviations', i, 'atoms'],
            message: `forkortelsen viser til ukjent atom «${id}»`,
          })
        }
      }
      const crossing = s.bonds.filter((bond) => inside.has(bond.a) !== inside.has(bond.b))
      if (crossing.length !== 1) {
        ctx.addIssue({
          code: 'custom',
          path: ['abbreviations', i, 'atoms'],
          message: `nøyaktig én binding skal gå ut av forkortelsen «${abbreviation.id}», fant ${crossing.length}`,
        })
      }
      if (abbreviation.level === 0) {
        const only = abbreviation.atoms.length === 1 ? abbreviation.atoms[0] : undefined
        if (!only || s.atoms.find((atom) => atom.id === only)?.el !== 'R') {
          ctx.addIssue({
            code: 'custom',
            path: ['abbreviations', i, 'atoms'],
            message: `forkortelsen «${abbreviation.id}» har level 0 og skal bestå av nøyaktig ett R-atom`,
          })
        }
      }
    })

    // Hver plassholder står i nøyaktig én forkortelse med level 0, så den alltid er en boks.
    s.atoms.forEach((atom, i) => {
      if (atom.el !== 'R') return
      const boxes = s.abbreviations.filter(
        (abbreviation) => abbreviation.level === 0 && abbreviation.atoms.includes(atom.id),
      )
      if (boxes.length !== 1) {
        ctx.addIssue({
          code: 'custom',
          path: ['atoms', i],
          message: `plassholderen «${atom.id}» skal stå i nøyaktig én forkortelse med level 0, fant ${boxes.length}`,
        })
      }
    })
  })
export type Structure = z.infer<typeof Structure>
