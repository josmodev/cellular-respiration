# Innholdsguide

Hvordan man skriver og kontrollerer innhold til Metabolismekart. Alt biokjemisk ligger i YAML-filer under `content/`, strukturformlene ligger i `structures/`, og plasseringen på kartet ligger i `layout/`. Koden i `src/` inneholder ingen biokjemi.

Skjemaet i [`src/model/schema.ts`](../src/model/schema.ts) er fasiten for hvilke felt som finnes. Denne guiden forklarer hvordan de brukes. Strukturformlene har sitt eget skjema i [`src/structure/schema.ts`](../src/structure/schema.ts).

## Grunnregler

1. **Alt innhold har kilde.** `review.sources` sier hvor påstandene er hentet fra. Det som ikke står der, forklares i `review.note`. Er noe feil, rettes det i YAML-filen; innholdet har ingen egen kontrollstatus.
2. **Aldri gjett.** Sidetall, EC-nummer, ChEBI- og Reactome-id, gennavn og tallverdier (ΔG°′, Km) skrives bare inn når de er hentet fra en kilde. Er du usikker, utelat feltet. Valgfrie felt fylles aldri med plassholdere.
3. **Egne ord.** Forklaringer skrives med egne ord. Ikke kopier tekst fra forelesningsfoiler eller lærebok. Vis til kilden med id og side.
4. **Tall for energiutbytte skrives ikke for hånd.** ATP, NADH og resten regnes ut fra `participants` i reaksjonene. Det eneste håndskrevne er `net` på veien, og det testes mot utregningen.
5. **Forelesningene er primærkilde.** Der lærebok og forelesning er uenige, følges forelesningen, og avviket føres i `review.note`. Stoff som ikke står i forelesningene, merkes som tillegg i `review.note` og ikke med en forelesning som kilde.
6. **En id endres aldri** etter at den er tatt i bruk. Lenker, layout og senere repetisjonskort henger på id-en. Vil du ha et annet navn, endre `name` eller legg til et alias.
7. Kjør `npm run check` før du regner deg som ferdig. Feilmeldingene sier hvilken fil, hvilken innføring og hvilket felt som er galt.

## Hvor ting ligger

Plasseringen bestemmer hvilken type filen leses som. En fil et annet sted under `content/` eller `layout/` gir feil.

| Plassering                                                    | Innhold                                  | Form       |
| ------------------------------------------------------------- | ---------------------------------------- | ---------- |
| `content/sources.yaml` eller `content/sources/*.yaml`         | Kilder (forelesninger, lærebok)          | liste      |
| `content/compartments.yaml`                                   | Kompartmenter                            | liste      |
| `content/metabolites.yaml` eller `content/metabolites/*.yaml` | Metabolitter, også ATP, NADH og hormoner | liste      |
| `content/enzymes.yaml` eller `content/enzymes/*.yaml`         | Enzymer                                  | liste      |
| `content/reactions.yaml` eller `content/reactions/*.yaml`     | Reaksjoner                               | liste      |
| `content/pathways.yaml` eller `content/pathways/*.yaml`       | Veier (ordnede trinn)                    | liste      |
| `content/histology.yaml`                                      | «I mikroskopet» for organellene          | liste      |
| `content/histology/tissues.yaml`                              | «I mikroskopet» for vevene på kartet     | liste      |
| `content/tissue-activity/activity.yaml`                       | Hvilke veier som går i hvilke vev        | ett objekt |
| `content/micrographs/micrographs.yaml`                        | bildene av ekte snitt ved tegningene     | liste      |
| `content/tissue/<vev>.yaml`                                   | «Vev»: typene og det de har felles       | ett objekt |
| `layout/world.yaml`                                           | Verdens størrelse, kompartmentformer     | ett objekt |
| `layout/<vei-id>.yaml`                                        | Plassering av én vei                     | ett objekt |
| `structures/<metabolitt-id>.yaml`                             | Strukturformelen til én metabolitt       | ett objekt |
| `content/concepts/*.yaml`                                     | Begrepskort (se «Kinetikk» under)        | liste      |
| `content/kinetics/modifiers.yaml`                             | Hemmere og aktivatorer                   | liste      |
| `content/kinetics/exercises.yaml`                             | Oppgavemaler til kinetikkøvelsen         | liste      |
| `content/module-weeks.yaml`                                   | Modulukene (se «Moduluker» under)        | liste      |
| `content/questions/areas.yaml`                                | Områdene i «Øv» (se «Øv» under)          | liste      |
| `content/questions/<navn>.yaml`                               | «Forklar kort»-spørsmål til «Øv»         | liste      |
| `content/exam/topics.yaml`                                    | Eksamenstemaene, i grupper               | ett objekt |
| `content/exam/papers.yaml`                                    | De offisielle settene, tema og vekttall  | ett objekt |
| `content/exam/depth.yaml`                                     | Hvor godt hvert trinn må kunnes          | ett objekt |
| `content/exam/genetic-code.yaml`                              | Den genetiske koden                      | ett objekt |
| `content/exam/tasks/*.yaml`                                   | Oppgavene til eksamensøvingen            | liste      |

En listefil er en YAML-liste der hver innføring starter med `- id: ...`. Bruk én fil per område når listen blir lang, for eksempel `content/reactions/glycolysis.yaml` og `content/enzymes/glycolysis.yaml`. Alle metabolitter kan ligge i `content/metabolites.yaml`, siden de deles mellom veier.

Nukleotidmetabolismen (moduluke 16) har filene `content/*/nucleotides.yaml`. Veiene der er skrevet og tegnet (`active`): syntesen av PRPP, nysyntesen av puriner til IMP, grenene fra IMP til AMP og til GMP, kinasene, syntesen av deoksyribonukleotider, gjenbruk av puriner, nedbrytningen av puriner (tre veier: AMP via IMP, AMP via adenosin og GMP), nysyntesen av pyrimidiner og tymidylatsyntesen. Stubben «til nukleotidsyntese» ved ribose-5-fosfat peker på PRPP-syntesen. I «Øv» er de området `area-nucleotides`.

Veiene etter glykolysen har én fil per område i hver mappe: `content/pathways/<område>.yaml`, `content/reactions/<område>.yaml`, `content/enzymes/<område>.yaml` og `content/metabolites/<område>.yaml` for stoffer bare det området bruker. Stoffer flere områder deler, står i `content/metabolites/shared-next.yaml`, unntatt dem som er mellomprodukter eller kofaktorer i sitronsyresyklusen: de står i `content/metabolites/tca.yaml` (acetyl-CoA, oksaloacetat, malat, CoA, CO₂, GTP, FAD med flere). Et stoff, et enzym eller en reaksjon har alltid bare én innføring, også når flere veier bruker den: malatdehydrogenase i matriks er én reaksjon for sitronsyresyklusen, malat-aspartat-skyttelen og glukoneogenesen, og suksinatdehydrogenase er ett enzym for trinn 6 i syklusen og kompleks II. En vei som står som `planned` i `content/pathways.yaml`, tas over ved å flytte innføringen til områdets egen fil. Den kan ikke stå begge steder (`duplicate-id`).

## Id-er og navn

**Id-er** er engelske, små bokstaver, tall og bindestrek (kebab-case ASCII): `fructose-6-phosphate`, `1-3-bisphosphoglycerate`, `pfk1`.

- En id må være unik i hele innholdet, også på tvers av typer. En reaksjon og et enzym kan ikke ha samme id.
- Metabolitt: det engelske navnet skrevet ut, med tall og bindestrek i stedet for komma: `fructose-1-6-bisphosphate`, `glyceraldehyde-3-phosphate`. Korte, innarbeidede forkortelser brukes for kofaktorene: `atp`, `adp`, `nad`, `nadh`, `pi`.
- Reaksjon: kort enzymbasert navn, fordi det er dette som står i lenken (`#/r/pfk1`): `hexokinase`, `pfk1`, `pyruvate-kinase`.
- Enzym: reaksjonens id pluss `-enzyme`: `pfk1-enzyme`, `hexokinase-enzyme`.
- Vei: `glycolysis`, `gluconeogenesis`, `tca-cycle`.
- Kilde: `lecture-glycolysis`, `textbook-...`.

**Navn** har alltid norsk og engelsk, og kan ha forkortelse og aliaser:

```yaml
name:
  nb: fosfofruktokinase-1
  en: phosphofructokinase-1
  abbr: PFK-1
  aliases: [fosfofruktokinase, PFK]
```

Det vises som «fosfofruktokinase-1 (phosphofructokinase-1, PFK-1)». Aliasene brukes til søk og til å godta svar i quiz.

- Norsk navn skrives med liten forbokstav, slik det står midt i en setning.
- Bruk ett fast norsk hovednavn per stoff, og legg andre skrivemåter i `aliases`.
- Bruk `-at`-formene (laktat, pyruvat, sitrat) og «bisfosfat», ikke «difosfat», for to fosfatgrupper på ulike karbonatomer.
- Bruk ekte tegn for hevet og senket skrift: `NAD⁺`, `H⁺`, `CO₂`, `H₂O`, `Mg²⁺`, `ΔG°′`. Ingen Markdown eller HTML i tekstfeltene.
- Følg foreleserens begreper der de avviker fra læreboka, og legg lærebokas variant som alias.

**Tekstfelt** (`oneLiner`, `mustKnow`, `note`, `explanation` og liknende) er norsk bokmål i ren tekst. Engelske fagtermer settes i parentes første gang de trengs: «substratnivåfosforylering (substrate-level phosphorylation)».

## Anførselstegn i YAML

De fleste tekster kan stå uten anførselstegn. Disse tilfellene må ha det, ellers leses de feil:

| Tilfelle                                                  | Feil                              | Riktig                              |
| --------------------------------------------------------- | --------------------------------- | ----------------------------------- |
| Komma inne i `{ ... }` eller `[ ... ]`                    | `{ nb: fruktose-1,6-bisfosfat }`  | `{ nb: 'fruktose-1,6-bisfosfat' }`  |
| Kolon fulgt av mellomrom                                  | `note: Merk: gjelder lever`       | `note: 'Merk: gjelder lever'`       |
| Mellomrom fulgt av `#` (resten blir en kommentar)         | `note: trinn #3 er irreversibelt` | `note: 'trinn #3 er irreversibelt'` |
| Tekst som ser ut som et tall                              | `loc: 16`                         | `loc: 's. 16'`                      |
| Tekst som starter med `[ { * & ! > \| ' " % @` eller `- ` | `note: [sic]`                     | `note: '[sic]'`                     |

Andre ting å vite:

- EC-nummer, datoer og andre verdier som består av tall og punktum eller bindestrek, skrives alltid i anførselstegn: `ec: '2.7.1.11'`.
- Sant og usant skrives `true` og `false`. `yes` og `no` er vanlig tekst og blir avvist der skjemaet venter sant/usant.
- «Ingen verdi» skrives `null` (brukes bare for `enzyme: null` på en spontan reaksjon). Valgfrie felt uten verdi utelates helt.
- En apostrof inne i enkle anførselstegn dobles: `'Lippincott''s'`.
- Lang tekst skrives med `>-`, som slår linjene sammen til ett avsnitt og gjør anførselstegn unødvendig:

  ```yaml
  oneLiner: >-
    Fruktose-6-fosfat får en fosfatgruppe til fra ATP. Merk: trinnet er irreversibelt,
    og det er her glykolysen først og fremst reguleres.
  ```

- Den korte formen `{ ... }` passer for små innføringer på én linje. Skriv den lange formen med innrykk når innføringen har tekst med komma.
- En feilstavet nøkkel gir feil («Ukjent nøkkel»). Det samme gjør et glemt anførselstegn rundt et komma, fordi resten av teksten da blir lest som en ny, ukjent nøkkel.

## Typene

Felt merket med stjerne er påkrevd. Alt annet kan utelates.

### Kilde (`content/sources.yaml`)

```yaml
- id: lecture-glycolysis # *
  kind: lecture # * textbook | lecture | article | guideline | database
  citation: >- # * forelesningstittel + moduluke, eller forfatter, tittel, utgave og år
    Forelesning «Glykolyse / Glycolysis», ...
  moduleWeek: 13 # moduluken (10–30). Skal alltid stå på en forelesning
  short: Forelesning «Glykolyse», moduluke 13 # kort navn til tabellene i banearket
  note: 'Lokal fil: SkoleForelesninger/Uke 13/glycolysis.pdf (ikke i git).'
```

Forelesnings-PDF-ene ligger bare lokalt og sjekkes aldri inn. Sidetall i `loc` er sidene i PDF-en.

`moduleWeek` er moduluken forelesningen hører til: ukenummeret i blokken, aldri kalenderuken. Ukevisningen på kartet og i banearket regnes ut fra dette feltet, se «Moduluker» under. Tallet må være det samme som «moduluke N» i `citation` (ellers feil: `source-module-week`), og en forelesning uten moduluke gir en advarsel (`source-no-module-week`).

### Kilder og merknad (`review`, på alle innføringer)

```yaml
review:
  sources: # hvor påstandene er hentet fra eller kan kontrolleres
    - { source: lecture-glycolysis, loc: 's. 16' }
  note: Usikker på om ADP skal med som aktivator.
```

På kompartmenter, metabolitter og veier kan `review` utelates. På enzymer og reaksjoner er feltet påkrevd, og testene krever minst én kilde.

### Kompartment (`content/compartments.yaml`)

```yaml
- id: imm # *
  name: { nb: indre mitokondriemembran, en: inner mitochondrial membrane, abbr: IMM } # *
  kind: membrane # * space | membrane
  separates: [ims, matrix] # bare membraner: [ytre side, indre side]
  parent: cytosol # bare rom: rommet det ligger inni
  organelle: mitochondrion
  review: { sources: [{ source: lecture-glycolysis, loc: 's. 16' }] }
```

### Metabolitt (`content/metabolites.yaml`)

```yaml
- id: fructose-6-phosphate # *
  name: { nb: fruktose-6-fosfat, en: fructose 6-phosphate, abbr: F6P } # *
  kind: main # * se under
  carbons: 6 # antall karbonatomer; slår på karbonsjekken
  hub: false # true = tegnes som større knutepunkt
  junctions: # forgreninger til andre veier, tegnes som grå stubber
    - { pathway: pentose-phosphate-pathway, note: Kobles til pentosefosfatveien. }
  review: { sources: [{ source: lecture-glycolysis, loc: 's. 16' }] }
```

`junctions` peker på veien slik den er lagt inn. Er veien skrevet som flere veier (glykogensyntesen og glykogenolysen), peker du på dem, ikke på en planlagt samlevei: «Knutepunkter» i «Øv» viser en forgrening til en planlagt vei som «ikke lagt inn ennå».

`kind` bestemmer hvordan stoffet tegnes:

| `kind`             | Bruk                                                                          |
| ------------------ | ----------------------------------------------------------------------------- |
| `main`             | Stasjon på linjen: glukose, pyruvat, mellomproduktene                         |
| `currency`         | Sidebue på reaksjonen: ATP, ADP, NAD⁺, NADH, Pi, CO₂, H₂O                     |
| `ion`              | H⁺ og andre ioner                                                             |
| `electron-carrier` | Koenzym Q, cytokrom c                                                         |
| `regulator-only`   | Finnes bare som regulator, for eksempel fruktose-2,6-bisfosfat                |
| `signal`           | Hormoner og andre signaler som bare står i `regulation.by`: insulin, glukagon |

Stoffer som alltid går i par, får `pairedWith` begge veier. Testene krever da at summen av paret er uendret i hver reaksjon, altså at det dannes én ADP for hver ATP som brukes:

```yaml
- { id: atp, name: { nb: ATP, en: ATP }, kind: currency, pairedWith: adp }
- { id: adp, name: { nb: ADP, en: ADP }, kind: currency, pairedWith: atp }
```

Andre felt: `enzymeBound` (sitter fast på enzymet, tegnes aldri fritt), `cannotCross` (membraner stoffet ikke passerer), `chebi`, `note`.

`arc` gir sidebuen farge på kartet når stoffet er med i den: `arc: energy` (ATP, ADP) gir oransje bue, `arc: redox` (NAD⁺, NADH) gir fiolett. Uten feltet er buen grå. Fargen er bare en hjelp for øyet. Teksten ved buen sier alltid hvilket stoff det er.

### Enzym (`content/enzymes/*.yaml`)

```yaml
- id: pfk1-enzyme # *
  name: { nb: fosfofruktokinase-1, en: phosphofructokinase-1, abbr: PFK-1 } # *
  kind: enzyme # * enzyme | multienzyme-complex | respiratory-complex | transporter | uncoupling-protein
  ec: '...' # EC-nummer, bare hvis det er slått opp; alltid i anførselstegn
  genes: []
  cofactors:
    - name: { nb: ..., en: ... }
      role: metal-ion # coenzyme | prosthetic-group | cosubstrate | metal-ion
      vitamin: B1 # bare for koenzymer som kommer fra et vitamin
      structures: [thiamine-pyrophosphate] # strukturformlene som tegnes ved koenzymet, se under
      note: ... # begynner med «Ikke fra forelesning» når forelesningen ikke nevner kofaktoren
  isozymes:
    - id: glucokinase # unik innenfor enzymet
      name: { nb: glukokinase, en: glucokinase, abbr: GK }
      tissues: [liver] # vevs-id-er: liver, skeletal-muscle, heart, brain, erythrocyte, adipose ...
      properties: Hva som skiller denne isoformen (Km, Vmax, regulering).
  subunits: [] # for komplekser: { id, name, cofactors, sharedWith, note }
  forms: # to former ved kovalent regulering, slik kilden navngir dem
    - { label: a, phosphorylated: true, active: true }
    - { label: b, phosphorylated: false, active: false }
  note: ...
  review: { sources: [{ source: lecture-glycolysis, loc: 's. 16' }] } # *
```

**Former (`forms`).** For et enzym som veksler mellom en fosforylert og en ikke-fosforylert form (glykogenfosforylase a og b, glykogensyntase a og b). Den ene formen er aktiv og den andre inaktiv, den ene har fosfatgruppe og den andre ikke. Kartet bruker formene i signalkaskaden: en pil fra en kinase eller fosfatase ender i formen enzymet får, med hel ring for den aktive formen, stiplet for den inaktive og et lite P-merke på den fosforylerte.

**Strukturformel ved et koenzym** (`structures` på en kofaktor, også under `subunits`). Id-ene er strukturfiler (`structures/<id>.yaml`, eller et alias i en av dem), og tegningene står ved koenzymet i detaljpanelet: TPP ved E1, lipoamid og CoA ved E2, FAD og NAD⁺ ved E3 i PDH-komplekset.

- Én id gir én tegning, forkortet så mye som trengs for å få plass i panelet (se «Forkortingsnivå» under).
- To id-er er de to formene koenzymet veksler mellom (`[lipoamide, dihydrolipoamide]`, `[fad, fadh2]`, `[nad, nadh]`). Peker de to strukturfilene på hverandre med `pair`, tegnes de side om side med forskjellen uthevet.
- Er strukturen også en metabolitt (FAD, NAD⁺, CoA), blir navnet under tegningen en lenke dit, og hele molekylet står der. Ellers (TPP, lipoamid, biotin) kan hele molekylet brettes ut på stedet, med merknaden fra strukturfilen.
- En id uten gyldig strukturfil gir feil (`cofactor-no-structure`). Utelat feltet for koenzymer som ikke er tegnet (jern-svovelsentre, metallioner).

### Reaksjon (`content/reactions/*.yaml`)

En reaksjon eies ikke av en vei. Den skrives én gang, i den retningen den går i den nedbrytende veien, og andre veier kan bruke den baklengs.

```yaml
- id: pfk1 # *
  name: { nb: ..., en: ... } # * hva som skjer, ikke enzymnavnet
  enzyme: pfk1-enzyme # * enzym-id, eller null for en spontan reaksjon
  compartment: cytosol # * der enzymet sitter
  participants: # * minst to
    - { m: fructose-6-phosphate, side: in, role: main }
    - { m: atp, side: in, role: co, n: 1 }
    - ...
  reversible: false # *
  flags: [rate-limiting] # se under
  deltaG0: -18.5 # ΔG°′ i kJ/mol, bare når tallet står i en kilde
  core: # * det som åpnes først i detaljpanelet
    oneLiner: ... # * én til to setninger
    mustKnow: [..., ...] # punktene eksamen spør om
    mnemonic: ... # huskeregel
  explanation: ... # lengre forklaring
  regulation: [...] # se under
  drivenBy: # det som driver reaksjonen uten å stå i ligningen, se under
    - { m: proton, from: ims, to: matrix }
  structureChange: { ... } # hva trinnet endrer i strukturformlene, se under
  skipChecks: { which: [pairs], reason: ... } # slår av en automatisk sjekk, med begrunnelse
  review: { sources: [{ source: lecture-glycolysis, loc: 's. 16' }] } # *
```

**Deltakere.** `side: in` er substrat og `side: out` er produkt, slik reaksjonen er skrevet. `n` er støkiometrien (standard 1, brøk er lov). `role: main` er stoffene på selve linjen i kartet, og `role: co` er det som tegnes som sidebue (ATP → ADP, NAD⁺ → NADH, Pi, H₂O, H⁺). Det er `main`-stoffene som bestemmer om veien henger sammen fra trinn til trinn.

**Flagg:** `rate-limiting`, `committed`, `substrate-level-phosphorylation`, `oxidative-decarboxylation`, `transport`, `proton-pumping`, `uncoupling`, `anaplerotic`.

**Regulering.** Én innføring per regulator:

```yaml
regulation:
  - by: amp # * metabolitt-id (hormoner er metabolitter med kind: signal)
    effect: activates # * activates | inhibits
    mechanism: allosteric # * allosteric | covalent | induction | repression | product-inhibition
    #   | substrate-availability | sequestration | respiratory-control | indirect | drug
    via: ... # kjeden frem til enzymet, for hormoner
    through: camp # leddet regulatoren virker gjennom (en annen regulator i samme liste)
    tissues: [liver] # utelatt = overalt der enzymet finnes
    isozyme: glucokinase # gjelder bare én isoform
    note: Signal om lav energiladning. # * hvorfor, med egne ord
```

Skriv påstander med vev eller isoform når de ikke gjelder overalt.

**Legemidler (`mechanism: drug`).** Et legemiddel eller et annet fremmedstoff som hemmer et enzym (allopurinol på xantinoksidase, metotreksat på dihydrofolatreduktase), legges inn som metabolitt med `kind: regulator-only`, slik 2,4-dinitrofenol er, og som regulering med `effect: inhibits` og `mechanism: drug`. Forelesningene sier som regel bare «hemmer», så hvordan legemiddelet virker (kompetitivt, via et omdannet stoff som 5-FdUMP), står i `note`. Står legemiddelet på lysbildet, men virker på et enzym som ikke er menneskets (trimetoprim og sulfonamider på bakterienes folatvei), legges det ikke inn som regulator: det står i teksten. Sykdommer (gikt, Lesch–Nyhan, ADA-mangel) har ikke eget felt. De står i `mustKnow` på trinnet de gjelder, og i `summary` på veien.

Bruk `mechanism: indirect` når regulatoren ikke virker på enzymet selv, men endrer mengden av en annen regulator. Insulin og glukagon binder for eksempel ikke til PFK-1: de styrer nivået av fruktose-2,6-bisfosfat, som er den allosteriske effektoren. Skriv kjeden i `via`.

**Signalkjeder (`through`).** Der kilden tegner kjeden ledd for ledd (glukagon → cAMP → proteinkinase A → fosforylasekinase → glykogenfosforylase), står hvert ledd som sin egen regulering, og `through` sier hvilket ledd det virker gjennom. Leddet `through` peker på, må selv ha en regulering av samme enzym i listen. Fortegnet på hvert ledd regnes ut: virker to ledd likt på enzymet, aktiverer det første det neste (glukagon øker cAMP). Kartet tegner kjeden som en signalkaskade ved enzymene (`cascade` i layouten, se under), og bare reguleringene som verken er med i en kjede eller er enden av en (de allosteriske), står som merker på enzymet. Banearket og detaljpanelet viser alle reguleringene som før.

**Vev på kartet.** Kartet tegner en levercelle (`tissue: liver` i `layout/world.yaml`). Et merke for en regulering som bare gjelder i andre vev, får vevet i parentes: «AMP (skjelettmuskel)» på glykogenfosforylase.

**Utheving i strukturformlene** (`structureChange`). Sier hvilke atomer og bindinger trinnet endrer. Når trinnet er valgt på kartets innerste zoomnivå, lyser de opp på tegningene av substrat og produkt. Detaljpanelet viser de samme tegningene under «Strukturer», med samme utheving og samme karbonnumre (`numbering`), og `note` står under dem.

```yaml
structureChange:
  highlight: # * metabolitt-id → tagger i den metabolittens strukturformel
    glucose: [o6]
    glucose-6-phosphate: [o6, phosphate-6]
  numbering: origin # own (standard) | origin = vis karbonnumrene fra heksosen
  align: { glucose: C6, glucose-6-phosphate: C6 } # metabolitt-id → atom-id, se under
  note: OH-gruppen på C6 får fosfatgruppen. # vises under tegningene i panelet
  review: # egne kilder, uavhengig av reaksjonens
    note: >- # * så lenge uthevingen ikke har kilder (sources)
      Ikke fra forelesning: uthevingen og forklaringen er utledet fra strukturformlene
      og vanlig lærebokkjemi. Sammenlign med forelesningens figur av trinnet.
```

- Metabolittene må være hovedstoffer (`role: main`) i reaksjonen.
- Taggene er de som står på atomene og bindingene i `structures/<metabolitt-id>.yaml`: `c1`–`c6`, `o1`–`o6`, `h1`–`h6`, `hydroxyl`, `carbonyl`, `carboxylate`, `phosphate-1`–`phosphate-6`, `ester`, `acyl-phosphate`, `enol-phosphate`, `enol`, `methyl` og noen til. Hele ordforrådet står øverst i `src/structure/schema.ts`. En tagg som ikke finnes i akkurat den strukturen, gir feil, og feilmeldingen lister taggene som finnes.
- Numrene i taggene er molekylets egne karbonnumre. `c1` i glyseraldehyd-3-fosfat er aldehydkarbonet, selv om det var C4 i fruktosen.
- `highlight` må nevne minst én metabolitt.
- `numbering: origin` brukes der poenget er å følge karbonene fra heksosen (aldolase). Tegningene til trinnet viser da heksosens numre, i parentes der de avviker fra molekylets egne. Numrene står alltid fremme mens trinnet er valgt, både på kartet og i panelet. Alle hovedstoffene må ha opphavsnumre (`origin` på atomene) i strukturformelen, ellers gir det feil (`highlight-no-origin`). Stoffene etter glyseraldehyd-3-fosfat har ingen. Opphavsnumrene på glyseraldehyd-3-fosfat gjelder bare molekylet som kommer rett fra aldolase, så ikke bruk `origin` på trinn 5 og utover.
- `align` stiller tegningene opp som «før og etter» i detaljpanelet: atomene du nevner, havner på samme vannrette linje, så det som er felles for substrat og produkt, står i samme høyde og bare det som endres, flytter seg. Velg atomer som svarer til hverandre (`pyruvate: C2` og `acetyl-coa: C1Y` er det samme karbonet). Tabellen `ALIGN` i `tests/structures-more.test.ts` sier hvilke atomer som hører sammen i hvert par, og testen der krever at alt paret har felles, faktisk havner på linje. Et hovedstoff du ikke nevner, midtstilles. Atom-id-ene (`C2`, `C1Y`) står i strukturfilen. En id som ikke finnes der, gir feil (`align-unknown-atom`). Feltet er valgfritt: glykolysens tegninger ligger allerede likt og trenger det ikke.
- Store molekyler (acetyl-CoA, suksinyl-CoA) tegnes forkortet under «Strukturer», som på kartet. Bryteren «Tegn hele molekylene» viser dem helt ut. Pass derfor på at taggene du uthever, sitter på atomer som ikke forsvinner inn i en boks: uthev `thioester`, ikke noe inne i CoA-delen.
- Uthev det som endres, ikke hele molekylet. I PDH-trinnet er det karboksylgruppen som går (`leaves-as-co2` på pyruvat) og den nye tioesteren i acetyl-CoA.
- Vær heller forsiktig: utelat feltet på en reaksjon der du ikke er sikker på hva som endres. Et trinn uten `structureChange` vises uten utheving.
- Uthevingen er innhold og har egen `review`.
- En utheving som ikke er hentet fra forelesningen, er et tillegg og skal si det: `review.note` begynner med «Ikke fra forelesning», og vises nederst i panelet under «Utheving i strukturformlene». Testene krever notatet så lenge `review` ikke har kilder. Når du har funnet trinnet i forelesningen, legger du inn kilden og skriver om eller fjerner notatet.

### Vei (`content/pathways.yaml`)

```yaml
- id: glycolysis # *
  name: { nb: glykolysen, en: glycolysis } # *
  status: active # * active | drafted | planned
  topology: linear # linear (standard) | cycle | branched | spiral
  compartments: [cytosol]
  per: glucose # stoffet ett gjennomløp regnes per
  steps: # ordnet
    - { reaction: hexokinase, phase: Investeringsfasen }
    - ...
    - { reaction: gapdh, times: 2, phase: Utbyttefasen }
    # i en annen vei: samme reaksjon baklengs, med en merknad som bare gjelder der
    # - { reaction: enolase, dir: reverse, times: 2, note: 'Går fra PEP til 2-fosfoglyserat her.' }
  net: { glucose: -1, pyruvate: 2, atp: 2, ... } # håndskrevet, testes mot utregningen
  summary: ...
  regulationSummary: ...
  moduleWeeks: # bare der moduluken ikke kan regnes ut fra kildene, se «Moduluker»
    primary: 14 # *
    also: [15]
    note: Hva ukene bygger på, og hva som må bekreftes. # *
  review: { sources: [{ source: lecture-glycolysis, loc: 's. 16' }] } # *
```

- `times` er hvor mange ganger trinnet går per enhet av `per`. Etter spaltingen til to trioser i glykolysen er det 2.
- `dir: reverse` kjører reaksjonen baklengs. Det er bare lov når reaksjonen har `reversible: true`. De irreversible trinnene må omgås med egne reaksjoner.
- `net` har fortegn: forbruk er negativt. Hvert `main`-stoff som ikke går i null, må stå der. Kofaktorer kan stå der, og da må tallet stemme.
- `status: planned` brukes for veier som ikke er bygget ennå, slik at stubber og `junctions` har noe å peke på. En planlagt vei har ingen trinn.
- `status: drafted` brukes når innholdet er skrevet, men veien ikke er tegnet på kartet ennå. Veien har trinn og får alle innholdssjekkene (referanser, sammenheng, par, karbon, nettoregnskap), men trenger verken layoutfil eller reservert område. Den vises i banearket med merket «ikke på kartet ennå», og på kartet ser området dens ut som for en planlagt vei. Når layoutfilen kommer, settes statusen til `active`. En `drafted` vei med layoutfil gir feil (`drafted-has-layout`).
- `topology` sier hvilken form veien har, og dermed hvilken sammenhengssjekk som kjøres. `linear` (standard): hvert trinn bruker et hovedprodukt fra trinnet før. `cycle`: som `linear`, og første trinn må i tillegg bruke et hovedprodukt fra siste trinn, slik at ringen er lukket. `branched` (flere grener eller innganger) og `spiral` (samme runde gjentas på et stadig kortere substrat, som i β-oksidasjonen): ingen sammenhengssjekk. Nettoregnskapet kontrolleres uansett form.
- `note` på et trinn er en merknad som bare gjelder i denne veien, og den vises først i «Må kunnes» i banearket. Bruk den på trinn med `dir: reverse`: tekstene på selve reaksjonen (`core`) er skrevet for retningen reaksjonen står i. Banearket snur ligningen og merker raden «går baklengs her», men teksten snur seg ikke.
- En vei bør ha ett tydelig nettoregnskap. Der to retninger eller to innganger deler enzymer (syntese og nedbrytning, NADH og FADH₂ inn i samme kjede), skrives de som hver sin vei som deler reaksjoner, ikke som én vei der summen ikke betyr noe.

**Transport og reaksjoner i en membran.** Et stoff er samme metabolitt uansett hvor det er. Kompartmentet oppgis på deltakeren med `at`:

```yaml
- id: mitochondrial-pyruvate-carrier
  compartment: imm # der transportøren sitter
  participants:
    - { m: pyruvate, side: in, role: main, at: cytosol }
    - { m: pyruvate, side: out, role: main, at: matrix }
  flags: [transport]
```

- Uten `at` regnes deltakeren som å være i reaksjonens `compartment`. Når `compartment` er en membran, skal derfor hver deltaker ha `at`.
- Protonpumping skrives på samme måte, med `flags: [proton-pumping]`: H⁺ inn med `at: matrix` og H⁺ ut med `at: ims`. Samme stoff kan stå flere ganger på samme side, i ulike kompartmenter.
- Nettoregnskapet (`net`) summerer per metabolitt og ser derfor ikke flyttingen: pyruvat som bare fraktes, går i null. Banearket viser i tillegg «Netto i hvert kompartment, for det som krysser en membran», regnet ut per kompartment. Det er der antall pumpede protoner og nettoen for en skyttel står. Tallet er netto i rommet, ikke bare det som er fraktet: H⁺ som dannes eller brukes i en reaksjon der, er med (oksidativ dekarboksylering gir +2 H⁺ i matriks, 1 med pyruvat gjennom bæreren og 1 fra «NADH + H⁺»). Linjen tar bare med stoffer som netto forsvinner i ett kompartment og dukker opp i et annet. Et stoff som bare brukes eller bare dannes flere steder (ATP i både matriks og cytosol), står ikke der.
- Et enzym som finnes i to kompartmenter (malatdehydrogenase i cytosol og i matriks), er to reaksjoner med hver sin id, fordi en reaksjon har ett `compartment`.
- Kompartmenter som ikke er tegnet på kartet ennå (ER-membranen), ligger i `content/compartments/shared-next.yaml` uten form i `layout/world.yaml`. Det er lov så lenge bare `drafted` veier bruker dem. ER-lumen ligger også der, men har fått en form: glukose-6-fosfatase i glukoneogenesen er tegnet i den.
- **Noe som driver reaksjonen uten å stå i ligningen** (`drivenBy`): H⁺ strømmer gjennom ATP-syntasen fra intermembranrommet til matriks, men forelesningen oppgir ikke hvor mange per ATP. Da kan H⁺ ikke stå som deltaker, for en deltaker må ha et antall. `drivenBy` sier bare hva som strømmer og fra hvilket rom til hvilket. Det tegnes som en pil gjennom enzymet uten tall, står i detaljpanelet som «Drives av H⁺ som strømmer fra … til …. Kilden oppgir ikke hvor mange.», og er ikke med i noe regnskap. Har kilden et tall, skrives stoffet som vanlig deltaker med `at` i stedet. Stoffet kan ikke stå begge steder (`driven-by`).

### Layout (`layout/*.yaml`)

Layout er bare geometri og deler kun id-er med innholdet. Koordinater er i verdensenheter med y nedover, og bør ligge på rutenettet (20).

```yaml
# layout/glycolysis.yaml
pathway: glycolysis # *
origin: [1200, 400] # * eneste verdenskoordinat; alt annet er lokalt fra dette punktet
template: { kind: linear, angle: 90, spacing: 160 } # * linear | cycle | membrane-row | free
chain: [glucose, glucose-6-phosphate, ...] # hovedkjeden, plassert av malen
nodes: # overstyring per node, og noder utenfor kjeden
  dihydroxyacetone-phosphate: { beside: glyceraldehyde-3-phosphate, offset: [-240, 0], label: W }
edges: # overstyring per reaksjon
  pfk1: { side: left }
shared: [] # trinn i veien som en annen vei tegner, se «Stiplede kopier og delte trinn»
leads: [] # prikket ledestrek til stasjonen der et produkt går videre, samme sted
ports: # prikket stubb til en annen vei
  - {
      from: glucose-6-phosphate,
      toPathway: glycogen-metabolism,
      at: [260, 160],
      label: til glykogen,
    }
ghosts: [] # stiplet kopi av en node som er plassert et annet sted
```

En stubb har en åpen pilspiss som viser retningen. Standard er `dir: out` (fører ut fra stasjonen, spissen står i enden). Med `dir: in` fører stubben inn til stasjonen, og spissen står ved stasjonen (`fra blodet`).

Et trinn med to hovedprodukter (spaltingen i glykolysen) tegnes som én linje som deler seg: grenen følger hovedsporet fra substratet og svinger ut etter `forkAt` verdensenheter (standard 135). Trinnummeret står da på den felles delen, like før delingen, og `enzymeAt` gjelder ikke. Et trinn med to hovedsubstrater (acetyl-CoA og oksaloacetat i sitratsyntase) tegnes speilvendt: grenen svinger inn på hovedsporet `forkAt` før produktet, og trinnummeret står på den felles delen etter sammenløpet. `forkBadge` (standard 30) er avstanden fra delingen til trinnummeret. Øk den der grenen løper inn fra samme side som kofaktorbuen står på, så buen får plass etter sammenløpet.

Trinnummeret står på sporet i nivåene «reaksjon» og «atom», der det bærer enzymnavnet og kofaktorbuen. I nivået «vei» er det for trangt mellom stasjonene til både pilhoder og nummer, så der står nummeret ved siden av sporet, på samme side som enzymnavnet (`side`). Blir to nummer stående tett når kartet er zoomet ut, flyttes det ene langs sporet med `enzymeAt` (0 til 1, standard 0,5). Romben på det hastighetsbegrensende trinnet står alltid på sporet.

- `linear`: node nummer i ligger i × `spacing` fra origo langs `angle` (0 = mot høyre, 90 = rett ned).
- `cycle`: nodene fordeles på en sirkel med `radius` rundt origo, fra `startAngle` (−90 = rett opp), med klokken som standard. Mer om ringen under.
- `free`: hver kjedenode må ha `at: [x, y]`.
- En node utenfor kjeden må ha `at` eller `beside` (samme sted som en annen node, pluss `offset`).
- `label` er siden navnet står på: `N`, `NE`, `E`, `SE`, `S`, `SW`, `W`, `NW`. Standard er `E`. `labelOffset: [dx, dy]` finjusterer navnet fra standardplassen på den siden, i etikettenheter (ikke verdensenheter). Bruk det bare der et pilhode ellers står helt inntil navnet, som ved stasjonene på en ring.
- `short: true` skriver forkortelsen (`abbr`) ved stasjonen i stedet for navnet: QH₂, O₂, H₂O og Pᵢ i oksidativ fosforylering. Bruk det der det er trangt og forkortelsen er det forelesningens figurer bruker.
- `short: mid` skriver forkortelsen bare i nivået «vei», og navnet med forkortelsen etter fra «reaksjon» og innover. Når kartet er zoomet ut, er navnene så store at de ikke får plass mellom stasjoner som står på en vannrett rad (sukkerne i pentosefosfatveien: Ru5P, R5P, Xu5P, S7P, E4P). Den blanke etiketten (Skjul navn) er kort i nivået «vei» og full lenger inne.
- `structure` bestemmer hvor strukturformelen står på innerste zoomnivå (se under). Feltet kan utelates.
- Bare hovedstoffene plasseres. Kofaktorbuer, enzymnavn og merker plasseres automatisk langs kanten. `edges.<reaksjon>.side` velger hvilken side enzymnavnet står på.
- Et stoff plasseres i nøyaktig én layout. En annen vei som bruker samme stoff, tegner kanten sin til den noden, eller legger inn en `ghosts`-kopi.
- Finnes samme stoff i to kompartmenter, får det én node i hvert: `pyruvate` i cytosol (plassert av glykolysen) og `pyruvate@matrix` i matriks. En reaksjon bruker noden i sitt eget kompartment, eller i det deltakeren har i `at`. Finnes ikke den noden, brukes noden uten kompartment. Slik går transporten inn i mitokondriet som én linje fra pyruvat i cytosol til `pyruvate@matrix`.
- `edges.<reaksjon>.via` er knekkpunkter i lokale koordinater. Hjørnene avrundes (radius 60). `corner` setter en annen radius, og `corner: 0` gir skarpe knekk (brukes der knekket ligger skjult inne i et tegn i membranen).
- `nameAt: [x, y]` (lokalt) er der veiens navn står på kartet i nivået «vei». Bruk det der flere veier møtes, slik at man ser hvilken vei et trinnummer hører til (PDH-linjen og anaplerosen har det). En ring får navnet midt i ringen uten at noe trengs, sammen med en liten rundpil som viser hvilken vei syklusen går. `tests/layout-ring.test.ts` sjekker at navnet ikke dekker en strek, en stasjon, et trinnummer eller en annen tekst.

**Ring (`cycle`).** Sitronsyresyklusen er tegnet slik, se `layout/tca-cycle.yaml`.

- `origin` er sentrum og `radius` radien, begge på rutenettet. Nodene i `chain` plasseres av malen og står derfor på sirkelen, ikke på rutenettet. Gi dem ikke `at` eller `offset`: en node som er flyttet av sirkelen, får rette streker i stedet for buer.
- Kanten mellom to naboer i kjeden følger sirkelen, også fra siste node tilbake til første. Vil du ha en annen rute for én kant, sett `route` eller `via` på den.
- Med klokken er `side: right` (standard) innsiden av ringen. Enzymnavn og reguleringsmerker står da inne i ringen, og kofaktorbuene utenfor. Navn (`label`), stubber og strukturformler legges på utsiden.
- Et hovedstoff utenfor ringen som går inn i et trinn (acetyl-CoA i trinn 1), plasseres under `nodes` med `at`. Det tegnes som en gren som svinger inn på buen `forkAt` før produktstasjonen og deler spor med ringen derfra. Stoffet må stå «bak» sammenløpet sett i ringens retning, ellers blir grenen en rett strek i stedet for en myk kurve. Trinnummeret står på den felles delen (`forkBadge`).
- `enzymeAt` flytter trinnummeret langs buen når det står for nær en stasjon eller en stubb (gjelder ikke trinn med gren).
- Pilene er de samme som ellers på kartet: pilhodene følger buen, et reversibelt trinn har hode i begge ender, og i nivået «vei» står trinnumrene ved siden av buen, på innsiden.
- Et enzym som sitter i en membran, men har substrat og produkt i samme rom (suksinatdehydrogenase, med `at: matrix` på begge), tegnes i det rommet. Bare et trinn som frakter noe over membranen, tegnes på membranen.
- `tests/layout-ring.test.ts` sjekker at stasjonene står jevnt på sirkelen, at enzymnavnene holder seg inne i ringen og kofaktorene utenfor på alle zoomnivåer, at ingen stubb krysser ringen, og at det er plass til en strukturformel utenfor ringen ved hver stasjon.

**Enzymer i en membran (`protein`).** Respirasjonskompleksene, ATP-syntasen og transportørene sitter i den indre mitokondriemembranen og tegnes der, se `layout/oxphos.yaml`:

```yaml
edges:
  complex-i:
    via: [[80, 0]] # sporet: opp fra NADH og bortover i membranen
    corner: 0 # skarpt knekk, skjult inne i tegnet
    arcAt: 0.1 # kofaktorbuen (NAD⁺) står på sporet, 10 % fra NADH
    protein:
      glyph: complex-i # formen: complex-i | complex-ii | complex-iii | complex-iv | atp-synthase | carrier | channel | peripheral | peripheral-inside
      at: [140, 0] # lokal posisjon. Tegnet festes til nærmeste punkt på den tegnede membranen
      mark: I # kort merke i tegnet (romertallet)
      badge: false # tegnet står i stedet for trinnummeret
      label: N # siden enzymnavnet står på: N | E | S | W
      labelOffset: [-110, -20] # finjustering av enzymnavnet, i verdensenheter
      flip: false # speilvend tegnet langs membranen
```

- Reaksjonen må sitte i en membran (`compartment` er en membran), ellers gir det feil (`layout-protein`). Membranen tegnet festes til, er den celletegningen har for kompartmentet (`compartments` i `layout/cell.yaml`).
- Formene står i `src/cell/proteins.ts`, i verdensenheter. De vokser med kartet, som membranen, og lipidene utelates under dem på innerste zoomnivå. Tegnet legges etter membranen. Går sporet tvers gjennom membranen ved tegnet (en transportør), legges det etter sporet.
- Sporet går gjennom tegnet: kroppen ligger over linjen, så den går inn i enzymet og kommer ut igjen. Legg knekkpunkter (`via`) inne i tegnet og bruk `corner: 0`.
- **Det som fraktes tvers gjennom**, tegnes av seg selv ut fra innholdet, som en fiolett pil gjennom tegnet: et sidestoff (`role: co`) som brukes i ett kompartment og dannes i et annet (H⁺ med `at: matrix` inn og `at: ims` ut, ADP i ADP/ATP-translokasen), og det reaksjonen har under `drivenBy`. Tallene i endene er de innholdet har: «5 H⁺» der protonene tas opp og «4 H⁺» der de slippes for kompleks I, slik forelesningens ligning er skrevet. Er tallene like, står det én tekst der pilen starter. Pilene vises fra nivået «vei», tallene fra nivået «reaksjon».
- Ved kofaktorbuen står bare det som ikke fraktes gjennom. En elektronbærer som er den andre formen av et hovedstoff i trinnet (Q når QH₂ er hovedprodukt), står heller ikke der: stasjonen for bæreren står for begge formene. Hele ligningen står alltid i detaljpanelet.
- `mark` og `badge: false` brukes for kompleks I–IV: trinn 2 i veien er kompleks III, og et «2» i tegnet ville forvirret. Tegnet er da det man velger. Transportørene beholder trinnummeret, som pyruvatbæreren. Merket skjules sammen med enzymnavnene («Skjul navn»). UCP-1 har også `badge: false`: de to trinnene i frikopling er to veier for det samme, ikke to trinn etter hverandre, og det er ikke plass til to trinnummer ved sløyfen når kartet er zoomet ut.
- `arcAt` flytter kofaktorbuen bort fra tegnet (NAD⁺ ved NADH under kompleks I). Feltet gjelder også et trinn uten enzym, der ingenting annet enn buen henger på trinnummeret: 2,4-dinitrofenol står i intermembranrommet, der H⁺ tas opp, ikke på membranen. Stoffet som utfører et trinn uten enzym (står uendret på begge sider), skjules sammen med enzymnavnene, fordi det står der et enzymnavn ellers ville stått.
- Et reversibelt trinn har et pilhode i hver ende. Går sporet inn i tegnet og ut igjen, leses de to endene som to piler ut av enzymet. Kompleks II er derfor tegnet med sporet som en bue som bare berører undersiden av hodet (knekkpunktet like innenfor kanten og stor `corner`), så hele buen fra suksinat til fumarat er synlig.
- En transportør (`carrier`) har to baner: hovedstoffet går 16 enheter til den ene siden av midten og det som følger med (eller går motsatt vei), 16 til den andre. Sett `at` 16 enheter til siden for sporet, og bruk `flip: true` for å bytte side.
- `peripheral` er et perifert enzym på utsiden av membranen (acyl-CoA-syntetase på cytosolsiden av den ytre mitokondriemembranen), `peripheral-inside` det samme på innsiden (CPT-II på matrikssiden av den indre). Sporet går inn i tegnet og ut igjen, som en bue som berører det.
- Et enzym i membranen uten trinnummer (`badge: false`) kan ha en stasjon tett inntil seg: translokasen i karnitinskyttelen står i det smale intermembranrommet rett ved acylkarnitin. Kravet om at trinnummeret står et stykke unna stasjonene, gjelder bare der det er et trinnummer.
- `tests/layout-membrane.test.ts` sjekker at hvert tegn står på membranen sin med utsiden riktig vei, at pilene krysser membranen slik innholdet sier, at stasjonene ligger i rommet sitt, og at ingenting ligger over cristae, ringen, PDH-trinnet eller navnene i celletegningen.

**Stiplede kopier og delte trinn (`ghosts` og `shared`).** En stasjon står ett sted. En vei som trenger samme stoff et annet sted, legger inn en stiplet kopi:

```yaml
ghosts:
  - { node: succinate, at: [200, 260], label: S }
shared: [malate-dehydrogenase]
```

- Kanten til en reaksjon i veien går til veiens egen kopi når den har en. Kompleks II står slik med kopier av suksinat og fumarat, som har stasjonene sine på ringen. Kjemien tegnes ikke en gang til: det er to reaksjoner med samme enzym, og velger man enzymet, lyser begge opp.
- Kopien må være en kopi av en plassert node, og stoffet må være hovedstoff i veien. `short: true` skriver forkortelsen. Helt ute i nivået «vei» står kopiene uten navn.
- `shared` er trinn i veien som en annen vei tegner. Malat → oksaloacetat i malat-aspartat-skyttelen er trinn 8 i sitronsyresyklusen og tegnes bare der. Har veien kopier av både substrat og produkt, får de en prikket strek mellom seg, med trinnummeret fra veien som har kopiene (en knapp tredel inn fra substratet). Streken fører til det samme trinnet når man velger den. Uten `shared` ville veien som står først i innholdet, tegnet trinnet. Et trinn under `shared` må være et trinn i en annen tegnet vei (`layout-shared`).
- `sharedJoins` er delte trinn (de står også under `shared`) der bare den ene enden er en kopi: streken går da mellom kopien og stasjonen selv. Glukoneogenesen går slik fra malat i cytosol, som er stasjonen til malat-aspartat-skyttelen, til sin egen kopi av oksaloacetat.
- `ghostsFrom: <vei-id>` lar en vei bruke kopiene til en annen vei i tillegg til sine egne. Variantene av glukoneogenesen (fra glyserol) ender slik i de samme kopiene som glukoneogenesen selv.
- En kopi har ingen strukturformel. Med `structure` på kopien (samme felt som på en node, gjerne bare `{ side: E }`) tegnes formelen ved kopien også. Bruk det der et trinn går mellom to kopier, så substrat og produkt kan sammenlignes der trinnet er tegnet (omgåelsene i glukoneogenesen). Uthevingen fra `structureChange` gjelder da kopiene trinnet går mellom, ikke stasjonene de er kopier av.

**To veier på samme spor.** En reaksjon tegnes én gang. Glukoneogenesen bruker sju av glykolysens trinn baklengs (`dir: reverse` i veien), og de er glykolysens piler. Når en tegnet vei er valgt, tegnes trinnene dens i den retningen veien går (det store pilhodet snur), og alle andre trinn nedtonet. Det samme skjer når en moduluke er valgt: et trinn fra en annen uke er fremhevet når en tegnet vei i uken bruker det, og peker den veien den veien går. Går to veier hver sin vei på samme trinn, tegnes det med to like hoder.

**Kopier for noen trinn, og trinn med samme stoff på begge sider.**

- `steps: [reaksjons-id, ...]` på en kopi: bare disse trinnene bruker kopien. De andre trinnene i veien går til selve stasjonen. Trinn i en vei som låner kopiene (`ghostsFrom`), kan også stå her.
- `toCopy: true` på et trinn der hovedstoffet er det samme på begge sider (forgreningsenzymet: glykogen → glykogen): trinnet går fra stasjonen til veiens kopi (eller kopien den låner), i stedet for i en sløyfe tilbake til stasjonen. Forgreningen og transferasen i avgreningen går slik fra glykogenkornet til én felles kopi av glykogen, og glukosidasen derfra til glukose.

**Vedheng til en kofaktorbue (`pendantOf`).** Et trinn der både substrat og produkt er sidestoffer (pyrofosfatase: PPᵢ + H₂O → 2 Pᵢ), tegnes uten stasjoner: det henger på buen til trinnet som danner substratet, på linjen under teksten «PPᵢ», med eget trinnummer og enzymnavn. Hovedsubstratet må være et sidestoff i trinnet det henger på (`layout-pendant`). Et klikk på vedhenget velger trinnet, og en lenke dit viser trinnet det henger på. Et vedheng kan henge i flere veier, ett i hver: pyrofosfatase henger både under PPᵢ fra UDP-glukose-pyrofosforylase (glykogensyntesen) og under PPᵢ fra acyl-CoA-syntetase (aktiveringen av fettsyrer). En lenke uten sted flyr til det første, og kartet velger det nærmeste der det vet hvor man står.

**Glykogenkornet (`glyph: granule` på en node).** Stasjonen tegnes som et korn av forgrenede kjeder i verdensenheter: figuren vokser med kartet, og pilene stopper ved kanten av den på alle zoomnivåer (`GRANULE` i `src/derive/layout.ts`). Navnet står utenfor kanten. Helt ute i nivået «vei» står kornet uten navn, som kopiene.

**Karbonregnskapet under enzymnavnet (`carbons: true`).** På et trinn som bare flytter karbon mellom sukkere (transketolase og transaldolase i pentosefosfatveien) kan karbonregnskapet stå som en linje under enzymnavnet: «C₅ + C₅ ⇌ C₃ + C₇», slik foreleseren skriver det. Tallene regnes ut fra `carbons` på hovedstoffene, i den retningen veien kjører trinnet, og linjen står ikke der et hovedstoff mangler tallet. Den skjules sammen med enzymnavnene.

**Trinnummeret på sporet (`badgeAside: false`).** I nivået «vei» står vanlige trinnummer ved siden av sporet. Der den siden er opptatt (trinnummeret til et naboområde), blir nummeret stående på sporet, som romben på et hastighetsbegrensende trinn.

**Signalkaskaden (`cascade`).**

```yaml
cascade:
  steps: [glycogen-phosphorylase, glycogen-synthase] # trinnene kjeden ender i
  nodes: # midten på hvert ledd, lokale koordinater
    camp: [495, 50]
    protein-kinase-a: [383, -24]
  targets: # hvor langs sporet pilen inn til enzymet ender (0–1)
    protein-kinase-a>glycogen-synthase: 0.18 # «ledd>reaksjon», eller bare reaksjons-id
  via: {} # knekkpunkter på en pil, med samme nøkkel
```

- Leddene og pilene kommer fra `through` i innholdet. Layouten sier bare hvor leddene står. Et ledd uten plass, eller en plass for noe som ikke er et ledd, gir `layout-cascade`.
- Pilene har samme tegn som reguleringsmerkene: pilspiss og + aktiverer, tverrstrek og ⊣ hemmer. Pilen inn til et enzym med `forms` ender i formen enzymet får, som et merke på sporet.
- Kaskaden står i verdensenheter og vises fra zoom 1 (litt inne i nivået «reaksjon», `CASCADE_LIMITS` i `src/map/cascade.ts`). Under det er det trangt for teksten.
- `arcAt` kan flytte kofaktorbuen på trinnene kaskaden ender i, og på trinnet et vedheng henger på: der trengs plassen ved trinnummeret.

**Trange stasjoner (`crowd`).** Der tre pilhoder møtes i én stasjon, tegnes alle litt mindre. `crowd: false` på en kant holder hodene til det trinnet utenfor tellingen. Bruk det bare der et nytt trinn kommer inn fra en side ingen andre hoder står på, så hodene som sto der fra før, ikke endrer størrelse (alanin inn til pyruvat nedenfra).

**Ledestreker (`leads`).** En prikket strek fra et sted i veien til stasjonen der et produkt av veien går videre. Den er ikke et trinn og kan ikke velges:

```yaml
leads:
  - { from: ubiquinol@imm, to: ubiquinol@imm, via: [[310, 70], [940, 70]], corner: 40 }
  - { from: malate-dehydrogenase, to: nadh@matrix, label: true, labelAt: 0.62 }
```

- `from` er en av veiens egne stiplede kopier (nodenøkkel), et delt trinn (reaksjons-id, streken starter ved trinnummeret) eller et lokalt punkt. `to` er en plassert stasjon. `via` og `corner` virker som på en kant. `label: true` skriver stoffets korte navn på streken (nivået «reaksjon»), `labelAt` sier hvor langs streken.
- Stoffet i `to` må dannes i et trinn i veien (`layout-lead`): streken viser hvor et produkt går videre, ikke en ny reaksjon.
- `carries: <metabolitt-id>` når streken fører et annet stoff enn det som står på stasjonen: FADH₂ fra β-oksidasjonen gir elektronene til koenzym Q, og streken går til stasjonen for QH₂. Da er det dette stoffet som må dannes i veien, og som står på streken med `label: true`.
- β-oksidasjonen har tre: acetyl-CoA fra kopien ved ringen til acetyl-CoA ved sitronsyresyklusen, FADH₂ til koenzym Q og NADH til NADH under kompleks I.
- De to skytlene bruker det til å vise poenget sitt. Glyserol-3-fosfat-skyttelen leverer QH₂: streken går fra kopien, i intermembranrommet over kompleks I, til koenzym Q i kjeden, så man ser at elektronene kommer inn etter kompleks I. Malat-aspartat-skyttelen leverer NADH i matriks: streken går fra trinn 3 til stasjonen for NADH under kompleks I.

**Multienzymkompleks.** Et enzym med `kind: multienzyme-complex` og `subunits` får delenzymene tegnet som en kapsel på sporet (E1, E2, E3 med koenzymene ved siden av), midt mellom substratstasjonen og trinnummeret. Det krever en rett kant som er lang nok (plassen mellom substratstasjonen og trinnummeret styres med `enzymeAt`). På en ring er det ikke plass, og der står delenzymene bare i detaljpanelet. Navnene i kapselen er forkortelsene (`abbr`) til delenzymene og koenzymene.

**Strukturformler på kartet.** Zoomer man helt inn, tegnes strukturformelen ved hver stasjon som har en fil i `structures/`. Tegningen står i verdensenheter (18 per bindingslengde) og vokser med kartet, og navnet står rett over den. Uten noe i layoutfilen står tegningen på samme side som navnet (`label`), fordi den siden allerede er valgt slik at den er fri:

| Side                   | Plassering                                                              |
| ---------------------- | ----------------------------------------------------------------------- |
| `E`, `W`               | Ved siden av stasjonen, midtstilt i høyden                              |
| `N`                    | Over stasjonen, midtstilt i bredden                                     |
| `S`                    | Under stasjonen, med navnet mellom stasjonen og tegningen               |
| `NE`, `NW`, `SE`, `SW` | Ved siden av og over eller under, så en stubb rett ut til siden går fri |

Passer ikke standarden, velges side og forskyvning per node:

```yaml
nodes:
  glucose-6-phosphate: { label: SE, structure: { side: E, offset: [40, 0] } }
```

- `side` er siden tegningen står på. Utelatt = samme som `label`.
- `offset` er `[dx, dy]` i verdensenheter fra standardplassen på den siden. Navnet følger med.
- `atom` og `atomAt` plasserer tegningen etter ett atom i stedet for etter boksen: `structure: { atom: C2, atomAt: [-2, -47] }` setter atomet `C2` 2 enheter til venstre for og 47 over stasjonen. Bruk det der to nabostasjoner skal stå på rad som «før og etter»: gi dem samme `dy` og atomene som svarer til hverandre (pyruvat i matriks `C2`, acetyl-CoA `C1Y` og sitrat `C5` står slik). De to feltene hører sammen, og `offset` brukes ikke samtidig. `side` bestemmer da bare hvilken vei navnet over tegningen er stilt. Et atom som ikke finnes i strukturfilen, gir feil (`layout-structure-atom`).
- Rundt en ring (`template: { kind: cycle }`) står tegningene utenfor ringen, på siden `label` peker. Blir det for trangt, øk `radius` eller flytt tegningen med `offset`. `tests/layout-ring.test.ts` sjekker at ingen tegning går inn i ringen, ut av veiens område eller over en membran eller crista.
- Testene i `tests/layout.test.ts` sjekker at ingen tegning eller navn ligger over et spor, en stubb, et enzymnavn, en kofaktorbue eller en annen tegning, og at tegningene holder seg inne i veiens reserverte område. Blir en test rød etter en endring, sier meldingen hva som kolliderer.
- Blir det for trangt mellom to stasjoner, øk `spacing` i malen heller enn å krympe tegningene. Tegnestørrelsen er felles for hele kartet, slik at alle molekyler har samme målestokk.

`layout/world.yaml` har `size`, `grid`, `compartments` (kompartment-id → `rect: [x, y, bredde, høyde]` med valgfri `radius`, eller `path`) og `zones` (reservert område per vei, med valgfri `labelAt: [x, y]` når navnet ellers ville stått oppå en membran). Områdene overlapper ikke, med ett unntak: `within: <vei-id>` sier at veien er en del av en større vei og ligger helt inne i området til den (elektrontransport fra suksinat, ATP-syntese og frikopling i oksidativ fosforylering, og glyserol-3-fosfat-skyttelen inne i sløyfen til malat-aspartat-skyttelen). Et slikt delområde har ikke eget veikort. `partOf: <vei-id>` sier at området hører til en annen vei uten å ligge inne i området til den: en variant av veien som er tegnet et annet sted (glukoneogenese fra alanin står ved pyruvat). Det har heller ikke eget veikort. Peker `partOf` på veien selv, er det et ekstra område for den samme veien, og hovedområdet står da først i listen (trinnet i ER-lumen i glukoneogenesen). Et område har enten `within` eller `partOf` (`zone-within`). For en bygget vei er `labelAt` der kortet med veinavnet står når hele cellen vises. Hver bygget vei har alltid et kort. Ville to kort ligget oppå hverandre, står det for veien med flest trinn på plassen sin, og det andre flyttes rett ned (eller opp) til nærmeste ledige plass. Havner et kort langt fra veien sin, flytt det med `labelAt`.

### Mikroskopi («I mikroskopet»)

En innføring i `content/histology.yaml` viser hvordan noe på kartet ser ut i mikroskopet. `figure` velger en egen tegning i `src/map/panel/HistologyFigure.svelte`, og `lookFor` skal ha like mange punkter som tegningen har tall, i samme rekkefølge. `compartments` og `metabolites` bestemmer hvilke paneler som lenker til innføringen. Et navn i `layout/cell.yaml` med `opens: <id>` kan klikkes på kartet.

Et vev på kartet er en innføring med `tissue: <vev>` (`content/histology/tissues.yaml`), med tegningen i `src/map/panel/SectionFigure.svelte`. Hvilke veier som går i vevet, står i `content/tissue-activity/activity.yaml`: én rad per vei eller gruppe av veier, med nivået for hvert vev (`'+++'` til `'-'` fra forelesningens vevstabell, ellers `ja` eller `'-'`). Et vev som mangler i en rad, er ikke oppgitt i forelesningene. En vei står i høyst én rad. Skjemaet står i [`src/tissue/activity.ts`](../src/tissue/activity.ts). Et nytt vev må også inn i `TISSUE_CHOICES` i `src/store/route.ts`.

Bilder av ekte snitt står ved siden av tegningen, se «Mikroskopbilder» under.

### Vev (`content/tissue/`)

Siden «Vev» (`#/vev`) har én fil per vev. Skjemaet står i [`src/tissue/schema.ts`](../src/tissue/schema.ts). Det felles står øverst i filen (`lead`, `traits`), og typene under `entries`:

- `group: type` er en type som også øves. `group: part` er noe flere typer har, som celleforbindelser.
- `figure` velger en egen tegning i `src/tissue/ui/TissueFigure.svelte`. `lookFor` har like mange punkter som tegningen har tall, i samme rekkefølge.
- `found` er stedene typen finnes. Øvingen spør om dem, så sett `ask: false` når et sted passer for flere typer.
- `slides` er snittnumrene i kursheftet.

Lenkene til UiOs digitale snitt har en tilgangsnøkkel og skal aldri i git. De skrives i `SkoleForelesninger/Histologi/lenker.md`, én per linje: `- Snitt 9, galleblære I, kurs 3: https://…`. Bare `npm run dev` leser filen, så lenkene kommer aldri med i et bygg.

### Mikroskopbilder (`content/micrographs/`)

Ved siden av hver tegning av et vev eller en organelle vises ett eller flere bilder av ekte snitt: på «Vev», i øvingen, i eksamensoppgavene og i «I mikroskopet». Skjemaet står i [`src/micrograph/schema.ts`](../src/micrograph/schema.ts).

```yaml
- id: small-intestine-villi # * også filnavnet: public/micrographs/small-intestine-villi.jpg
  figures: [small-intestine, simple-columnar] # * tegningene bildet hører til
  title: Tarmtotter i tynntarmen # *
  text: Innfelt ses mikrovilli i elektronmikroskopet. # det man ser, med egne ord
  marks: # fasiten til bokstavene som står på bildet
    - { at: A, name: begercelle }
  after: [simple-cuboidal] # tegninger der bildet røper svaret, og først vises etter at man har svart
  source: { source: exam-sensor-guidance, loc: 'vår 2026 spm. 1' } # *
```

- Rekkefølgen i filen er rekkefølgen bildene vises i.
- Hver tegning må ha minst ett bilde (`tests/micrographs.test.ts`).
- Bildene ligger i `public/micrographs/` og følger med til den publiserte versjonen. De er opphavsrettsbeskyttet, og studenten styrer selv tilgangen til siden. Ta aldri med tilgangsnøkler eller navn på studenter i et bilde.
- Hver id må ha en bildefil, og hver bildefil en id (`tests/micrographs.test.ts`).

## Moduluker

**Moduluke** er ukenummeret i blokken (10–30). Det er ikke kalenderuken, og ingenting i innholdet eller appen regner om mellom de to. Skriv alltid «moduluke», aldri bare «uke».

«Moduluke» over kartet og over veivelgeren i banearket markerer det som hører til én moduluke («bare denne») eller til og med den («til og med»). Valget står i adressen (`#/kart?moduluke=13&modus=tom`). Hva som hører til hvilken uke, regnes ut fra innholdet (`src/derive/moduleWeeks.ts`). Du skriver det bare ett sted: `moduleWeek` på kilden.

Oppgavene og kortene i «Øv» får moduluken sin fra den samme utregningen, og pensumvalget der («Til og med moduluke N») bruker den samme regelen for «til og med». Se «Moduluker i Øv» under «Øv».

**Slik regnes ukene ut**

- **Reaksjon:** uken til den første forelesningen i `review.sources`. **Hovedkilden står først.** Senere forelesninger tar ofte opp igjen et trinn (glukoneogenesen viser til heksokinase), og de ukene er kryssreferanser: de står i detaljpanelet, men markeres ikke på kartet. Har reaksjonen ingen forelesning som kilde, brukes kildene til enzymet.
- **Vei:** uken til den første forelesningen i veiens egne `review.sources`. Har veien ingen forelesning som kilde, er det uken flest trinn har (står to likt, den tidligste).
- **Enzym og metabolitt:** egne kilder, ellers reaksjonene de er med i.
- En kilde uten `moduleWeek` (lærebok, database) teller ikke.

Skal en reaksjon eller vei høre til en annen uke enn den havner i, flytt riktig forelesning først i `review.sources`.

**Overstyring på en vei (`moduleWeeks`).** Bruk den bare der utregningen ikke kan vite svaret:

- en vei som foreleses i én uke og tas opp igjen i en annen: `primary` er uken den foreleses i, `also` de andre. Veien markeres da i begge, og detaljpanelet viser «også moduluke 15». Trinnene i veien følger med.
- en planlagt vei (`status: planned`) uten trinn: `primary` gjør at det reserverte området kan markeres.

`note` er påkrevd og sier hva ukene bygger på og hva som må bekreftes (LSB-ark, blokkplan, timeplan). Den vises i detaljpanelet. Sett aldri en uke uten at en kilde, blokkplanen eller et oppgaveark sier det: en vei uten uke markeres ikke, og det er riktigere enn en gjetning. Når en planlagt vei blir skrevet og får forelesninger som kilder, fjernes overstyringen hvis utregningen gir samme svar.

**Modulukene selv (`content/module-weeks.yaml`).** Én innføring per moduluke som skal kunne velges. Filen sier hva uken heter og hvilken rolle den har, ikke hvilke veier som hører til den.

```yaml
- week: 11 # * moduluke, 10–30
  title: Membraner og membranfysiologi # * temaet i blokkplanen
  role: support # * core = har veier på kartet | support = støtteuke uten egne veier
  note: >- # vises i oppsummeringen. Si fra når uken har lite eller ingenting på kartet
    Ingen metabolske veier. ...
  marks: # bare støtteuker: det på kartet som bruker stoffet fra uken
    compartments: [plasma-membrane] # markeres med en strek langs membranen
    reactionFlags: [transport] # trinn med et av disse flaggene
    enzymeKinds: [transporter] # trinn der enzymet er av en av disse typene
  link: kinetics # en annen visning som dekker uken (bare kinetics finnes)
  review: { note: Hvor tittelen og valgene kommer fra. }
```

- En uke kan velges når den står her, eller når minst én vei eller reaksjon hører til den.
- **Støtteuker** (`role: support`) har ingen veier. Et trinn markeres likevel for en støtteuke når `marks` treffer det, eller når kildene til trinnet eller enzymet viser til en forelesning fra uken (PFK-1 viser til forelesningen om enzymregulering i moduluke 12). Det betyr ikke at trinnet er forelest i den uken, og detaljpanelet sier det.
- Har en uke ingenting på kartet, skal `note` si det rett ut. Appen viser da notatet og markerer ingenting.

**Når nye forelesninger kommer:** legg kilden inn med `moduleWeek`, og list den først i `review.sources` på det som er forelest der. Mer trengs ikke: veiene, trinnene, banearket og oppsummeringen følger etter. Kontroller overstyringene mot timeplanen når den foreligger. De som bygger på LSB-arkene (fettsyrenedbrytningen og ketonlegemene i moduluke 14 og 15), er foreløpige. Fettsyresyntesen hadde en slik overstyring som læreboktillegg til den fikk sin egen forelesning i moduluke 15. Da kom forelesningen først i kildene til veien og trinnene, og overstyringen ble fjernet fordi utregningen gir samme uke.

## Strukturformler (`structures/`)

Én fil per metabolitt, med samme navn som metabolittens id: `structures/glucose-6-phosphate.yaml`. Filen beskriver tegningen atom for atom. Atomene og bindingene i de tolv filene for glykolysen er kontrollert maskinelt mot PubChem (`tests/structures.test.ts`), så dem endrer du ikke uten grunn. Feltene du leser og eventuelt retter, er disse:

```yaml
id: glucose-6-phosphate # * metabolittens id
projection: haworth # * haworth | fischer | skeletal
drawnAs: 'D-glukopyranose-6-fosfat, tegnet som i forelesningen (α-anomer, Haworth-projeksjon)' # *
note: >- # vises under tegningen i detaljpanelet
  Figurene i forelesningen tegner OH-gruppen på C1 ned, altså α-anomeren ...
review: { note: ... } # valgfritt
pair: { with: ..., atom: ..., highlight: [...] } # den andre formen av molekylet, se «To former» under
atoms: [...] # hvert atom har tagger (tags) som structureChange viser til
bonds: [...]
groups: [...]
```

- `drawnAs` står som undertekst til tegningen i detaljpanelet.
- `note` er stedet for forbehold om tegnevalget: hvilken anomer som er tegnet, hvordan karbonene er nummerert, og hva som er tillegg til forelesningen. Den vises alltid sammen med tegningen.
- En metabolitt uten fil, eller med en fil som ikke er gyldig, vises bare med navn.

Slik vises de:

- **På kartet:** zoom helt inn (hjul, klyp, `+` eller knappen «Strukturformler»). Karbonnumrene kommer frem når tegningene er store nok til at de kan leses.
- **I detaljpanelet for en metabolitt:** stor tegning, `drawnAs`, bryter for karbonnumre og `note`. Har molekylet en annen form (`pair`), står de to side om side under «De to formene».
- **Fra en kofaktorbue eller et reguleringsmerke:** hvert navn ved buen (ATP, NAD⁺, CoA, CO₂, Pᵢ, H₂O …) og hvert reguleringsmerke kan velges med klikk eller med Tab og Enter, og åpner stoffet i detaljpanelet med strukturformelen. Det gjelder alle veier på kartet og krever ingenting i innholdet utover at stoffet har en strukturfil. Stoffer uten fil (H⁺, Ca²⁺, hormonene) åpnes uten tegning.
- **I detaljpanelet for et trinn:** substrat og produkt under «Strukturer» (`structureChange`), og koenzymenes tegninger under «Kofaktorer» eller «Delenzymer og koenzymer» (`structures` på kofaktoren).
- **Selvtest:** med «Skjul navn → Metabolitter» står tegningene igjen uten navn («hvilket molekyl er dette?»). Knappen «Strukturer» skjuler tegningene i stedet («tegn molekylet selv»). Et klikk avslører ett navn eller én tegning. Navnene ved kofaktorbuene følger samme regel som reguleringsmerkene: bare et stoff som også er en stasjon på kartet, blir «?». Med «Strukturer» skjult holdes også parene og koenzymtegningene i panelet tilbake.

### Generiske stoffer: plassholderen R

Lipidene og fettsyrene har fettsyrekjeder av vilkårlig lengde, slik forelesningen tegner dem (R₁, R₂, R₃). Kjeden står som et eget «atom» med `el: R`, som alltid tegnes som en boks:

```yaml
atoms:
  - { id: R1, el: R, x: 3, y: 0, tags: [acyl-1] }
abbreviations:
  - { id: r1, label: 'R₁', level: 0, atoms: [R1], tags: [acyl-1] }
```

- R har nøyaktig én binding og ingen ladning, `label` eller `show`. Den står alene i en forkortelse med `level: 0`, som betyr «alltid en boks», også når resten av molekylet tegnes helt ut.
- Samme mekanisme brukes for proteinet ACP i acyl-ACP («ACP» er en del av enzymet).
- Formelen regnes med R som eget «grunnstoff»: triacylglyserol har tre R i formelen. Det finnes ingen PubChem-post for et generisk stoff, så tegningene kontrolleres i stedet mot de entydige stoffene de bygger på: ryggraden atom for atom mot glyserol-3-fosfat og glyserol, hodegruppen i fosfatidylserin mot serin, cytidinfosfatet i CDP-diacylglyserol mot CMP, CoA-delen i acyl-CoA mot acetyl-CoA og kolesterolesteren mot kolesterol (`GENERIC_IDS` i `tests/structures-more.test.ts`). En ny generisk fil må stå der.
- Kolesterolesteren er kolesterol med R–C(=O)–O– på C3, med samme koordinater og kiler for kjernen. Den har i tillegg boksen «kolesteryl» på nivå 2 (alt unntatt O3), så kartet og trinnpanelet viser bare esterbindingen og acylgruppen; stoffpanelet tegner hele molekylet.
- Alle ni glyserolipidene har samme ryggrad med samme koordinater: R₁ øverst til høyre, R₂ til venstre og fosfat, hodegruppe eller R₃ nederst til høyre, som figuren av TAG-syntesen i forelesningen. Da er det bare det som endres i hvert trinn, som er forskjellig fra tegning til tegning.

### To former av samme molekyl (`pair`)

NAD⁺ og NADH, FAD og FADH₂, ATP og ADP, GTP og GDP, NADP⁺ og NADPH, lipoamid og dihydrolipoamid er samme molekyl i to former. `pair` i strukturfilen kobler dem sammen, og detaljpanelet tegner dem side om side med forskjellen uthevet:

```yaml
# structures/nad.yaml
pair: { with: nadh, atom: N1N, highlight: [hydride] }
# structures/nadh.yaml
pair: { with: nad, atom: N1N, highlight: [hydride] }
```

- `with` er den andre formens struktur-id. Paret må gå begge veier, ellers meldes det og tegnes ikke.
- `atom` er et atom som står i samme punkt i begge tegningene (samme som i tabellen `ALIGN`). Tegningene stilles opp etter det.
- `highlight` er taggene i denne filen som merker det som skiller formen fra partneren: `hydride` (C4 i nikotinamidringen, og H-en som er kommet til i NADH), `n1` og `n5` (flavinringen), `phosphate-gamma` (ATP og GTP), `disulfide` og `thiol` (lipoamid). Listen er tom der forskjellen er at noe mangler (ADP har ikke γ-fosfatet). Taggene må sitte på atomer som fortsatt er tegnet på det mest forkortede nivået, for det er det nivået paret tegnes i.
- Begge tegnes forkortet til delen som er forskjellig. Hele molekylet står rett over, i den vanlige tegningen. Får de ikke plass ved siden av hverandre i panelet, krympes de litt, og hjelper ikke det, står de under hverandre med `atom` i samme kolonne.
- Paret skal være det samme som `pairedWith` på metabolittene. Testene krever det.

### Store molekyler: forkortinger, ringer i strekformler og aliaser

Tegningene som kom etter glykolysen (sitronsyresyklusen, ATP og de andre energibærerne, NAD⁺, FAD, CoA, TPP, lipoamid, biotin, aminosyrene) kontrolleres på samme måte mot PubChem, i `tests/structures-more.test.ts` med fasiten i `structures/reference-more.yaml`. Kontrollen går alltid på hele atomsettet. Noen felt finnes bare i disse filene:

```yaml
id: acetyl-coa
aliases: [...] # andre metabolitt-id-er som skal gi samme tegning (coenzyme-a har `coa`)
projection: skeletal
haworthRings: # ringer tegnet som Haworth-ringer midt i en strekformel (ribose)
  - [C1R, C2R, C3R, C4R, O4R] #   høyere enn ringatomet = over ringplanet, lavere = under
fischerCentres: [C2T, C3T, C4T] # karboner tegnet som Fischer-kryss (ribitolkjeden i FAD)
abbreviations: # deler som kan slås sammen til en boks med navn
  - id: adp-3-phosphate
    label: '3′-fosfo-ADP' # teksten i boksen
    level: 1 # 1 = slås sammen først, 2 = bare på det mest forkortede nivået
    atoms: [C1R, C2R, ...] # atomene som skjules; nøyaktig én binding går ut av gruppen
  - id: coa
    label: 'CoA'
    level: 2
    atoms: [...] # alt bortenfor svovelet
```

- **Forkortingsnivå.** Tegnekoden har tre nivåer (`abbreviation: 0 | 1 | 2`): hele molekylet, de største tilskuerdelene som bokser, og bare den delen som reagerer (tioesteren i acetyl-CoA, nikotinamidringen i NAD⁺, fosfatkjeden i ATP). `structureDetail(størrelse, { structure, maxWidth, maxHeight })` velger det minst forkortede nivået som får plass. Boksen henger i den ene bindingen som går ut av gruppen; `at: [x, y]` flytter den om nødvendig.
- **På kartet.** Et molekyl uten forkortelser tegnes alltid helt ut ved stasjonen. Et molekyl med forkortelser (acetyl-CoA, suksinyl-CoA) tegnes i det minst forkortede nivået som får plass på 7,5 × 6 bindingslengder (`mapStructureForm` i `src/map/view.ts`), så det bare er den delen som reagerer som står tegnet ut. Hele molekylet står i detaljpanelet.
- **Karboksylat som «COO⁻».** `compactCarboxylate` skriver karboksylatgrupper slik forelesningens figurer gjør. Gruppene finnes automatisk og trenger ingenting i filen.
- **Par skal ligge likt.** NAD⁺ og NADH, ATP, ADP og AMP, CoA og acetyl-CoA, og naboene i sitronsyresyklusen har samme koordinater for alt som ikke endres. Testene krever det, så flytter du et atom i én fil, må du flytte det i partneren også.
- **Par på kartet.** Standardplasseringen (`anchor="center"`) midtstiller hver tegning på sin egen boks, og da havner ikke de felles atomene i et par på samme sted. Skal to tegninger vises som før og etter, gis begge samme `x`, `y` og `alignAtom` (et atom som svarer til hverandre i de to, f.eks. `C1R` i ATP og ADP, `C2` i pyruvat og `C1Y` i acetyl-CoA). Hvilke atomer som hører sammen for hvert par står i tabellen `ALIGN` i `tests/structures-more.test.ts`. I innholdet brukes tabellen tre steder: `structure.atom` på en node i layouten (stasjoner på rad), `structureChange.align` på en reaksjon (substrat og produkt i panelet) og `pair.atom` i strukturfilen (to former av samme molekyl).
- **Ladninger og tautomerer.** Fosfat og karboksylsyrer er tegnet deprotonert, aminogrupper protonert (pH ≈ 7). Regelen for hver gruppe står øverst i `structures/reference-more.yaml`, og pH 7-formen står der som SMILES (`physiological.smiles`). InChI skiller ikke tautomerer (laktam/laktim i guanin, amid/iminol) og sier ikke hvilket atom som bærer ladningen; derfor sammenlignes tegningen også med denne SMILES-strengen.
- **Metylgrupper** skrives alltid ut (`show: true`, «CH₃» eller «H₃C»), også i strekformler. En bar strek-ende brukes ikke.
- **Tagger.** I tillegg til glykolysens: `thioester`, `thiol`, `disulfide`, `anhydride`, `phosphate-alpha`/`-beta`/`-gamma`, `leaves-as-co2`, `oxidised`, `trans`, `cis`, `hydride`, `n1`, `n5`, `acetyl`, `succinyl`, `reactive-carbon` og navnene på delene (`adenine`, `ribose`, `nicotinamide`, `isoalloxazine` …). Hele listen står i `src/structure/schema.ts`. `leaves-as-co2` står også på C1 i pyruvat, men gjelder der bare PDH-komplekset: uthev den i det trinnet, ikke på veien til laktat, alanin eller oksaloacetat.
- **Moduluke 15** (aminosyrer og ureasyklus, lipidsyntese, kolesterol) har egne tagger: `alpha-amino` og `alpha-carbon` på alle aminosyrene (α-ketosyrene har `carbonyl` på C2), `carbamoyl`, `guanidino`, `urea-carbon`, `urea-n-ammonia` og `urea-n-aspartate` gjennom ureasyklusen og på kildene (bikarbonat, ammonium, aspartat), `added-carboxyl` i malonyl-CoA, `reduced-carbon` i HMG-CoA og mevalonat, `acetoacetyl` i acetoacetyl-CoA, `isoprene-unit` og `isoprene-1` … `isoprene-6` i IPP, DMAPP, GPP, FPP og skvalen, `ring-a` … `ring-d`, `delta-5` og `side-chain` i kolesterol, lanosterol og 7α-hydroksykolesterol, og `o7` på OH-gruppen kolesterol-7α-hydroksylase setter på. Hele listen står i `src/structure/schema.ts`.
- **Ekstra tegninger.** `glutamate-c5-top` og `alpha-ketoglutarate-c1-top` er de samme to molekylene tegnet en gang til, snudd 180°, slik at α-ketosyren og aminosyren i en transaminering står i samme stilling (α-ketoglutarat har C1 nederst i sitronsyresyklusen, men øverst i forelesningens figur av transamineringen). `ribose-5-phosphate-furanose` er på samme måte en ekstra tegning av ribose-5-fosfat, men av en annen form (ringen i stedet for den åpne kjeden). Alle tre står i tabellen `ALTERNATE_FORMS` i `tests/structures-more.test.ts` (ekstra tegning → metabolittens id). De er ikke metabolitter og skal ikke stå i `content/`. Kartet og panelet slår opp tegningen på metabolittens id og viser derfor foreløpig bare den vanlige tegningen; de ekstra vises på forhåndsvisningssiden.
- **Se dem samlet:** `npm run dev` og åpne `/structures-preview.html`. Visningen «forkortingsnivåer» viser hvert nivå ved siden av hverandre, og «galleri» viser en hel gruppe i samme målestokk.

## Kinetikk (`content/concepts/` og `content/kinetics/`)

Kinetikkøvelsen (`#/kinetikk`) har eget innhold som ikke er en del av kartet. Skjemaet står i [`src/kinetics/schema.ts`](../src/kinetics/schema.ts), og filene leses i `src/kinetics/load.ts`. De samme grunnreglene gjelder: forelesningen er primærkilde, og det som ikke er forelest, merkes «Ikke fra forelesning». Id-er får prefikset `concept-` eller `exercise-`, så de ikke kolliderer med metabolitter og reaksjoner.

### Begrepskort (`content/concepts/*.yaml`)

```yaml
- id: concept-km # *
  term: { nb: Michaelis-konstanten, en: Michaelis constant, abbr: Km } # * forkortelsen vises først på kortet
  group: kinetics # * enzymes | kinetics | inhibition | regulation | thermodynamics
  week: 12 # * moduluke
  definition: >- # * kort, med egne ord
    Substratkonsentrasjonen som gir halv maksimal hastighet ...
  keywords: # * stikkord i sensorveiledning-stil: det et kort svar bør inneholde
    - '[S] ved ½ Vmax'
  lectureNote: >- # hvor forelesningen forenkler eller avviker, og det som ikke er forelest
    Forenkling: ...
  review: # *
    sources:
      - { source: lecture-enzyme-kinetics, loc: 's. 7–9' }
```

### Hemmere og aktivatorer (`content/kinetics/modifiers.yaml`)

Én innføring per type. `model` velger regnemodellen (`competitive`, `non-competitive`, `uncompetitive`, `k-activator`), og `km` og `vmax` (`increases`, `decreases`, `unchanged`) sier hva som skjer med de tilsynelatende verdiene. Lasteren kontrollerer at teksten stemmer med regnemodellen. `origin` er `lecture` (forelest), `exam` (brukt på eksamen) eller `extra` (læreboktillegg). Typer med `extra` vises bare på lekeplassen, merket «Ikke fra forelesning», og brukes aldri i øvelsene. `keywords` legges til i løsningen på oppgaver med den typen.

### Oppgavemaler (`content/kinetics/exercises.yaml`)

Én mal per oppgavetype (`type`). Malen har oppgaveteksten (`prompt`), løsningsstikkordene (`solution`), en eventuell merknad om konvensjoner (`convention`) og dataene typen trenger. Tallene lages av generatorene i `src/kinetics/generate.ts` fra et frø og er øvingstall, ikke måleverdier. Tall som er fakta (Km for heksokinase og glukokinase, ΔG for de koblede reaksjonene i forelesningene) står i malen med kilde.

Tekstene bruker plassholdere i krøllparentes, for eksempel `{km}` og `{concUnit}`. Hvilke som finnes, står i kommentaren over hver mal. En ukjent plassholder gir feil når innholdet lastes.

Andre felt i malene:

- `solutionTable` (bare `mm-read`): løsningsstikkordene for tabellvarianten, som ikke kan vise til en kurve.
- `hints`: hint til flervalgsdelene, vist når svaret er feil. Nøkkelen er id-en til delen (`affinity`, `spontaneous` …). Hintet skal peke på hva man skal se etter, uten å si hva som er riktig. For `type` i `lb-modifier` er teksten en mal med `{choice}` og `{signature}`, som fylles med navnet og `plotSignature` for alternativet som ble valgt. Et hint til en del som ikke finnes, gir feil når innholdet lastes.
- `review.note` vises under kildene i løsningen. I oppgaver med hemmer eller aktivator vises også notatet til typen fra `modifiers.yaml`. Stikkord som ikke er fra forelesningen, begynner med «Ikke fra forelesning».

## Øv (`content/questions/`)

«Øv» (`#/ov`) har to slags innhold. Det håndskrevne er spørsmålene i eksamensform og områdene de sorteres i. Alt annet («Hva skjer når», «Knutepunkter», «Kort» og «Kartquiz») lages av innholdet til kartet og trenger ingen egne filer: retter du en regulering i `content/reactions/`, er oppgaven rettet. Skjemaet står i [`src/quiz/schema.ts`](../src/quiz/schema.ts), og filene leses i `src/quiz/load.ts`.

### Områder (`content/questions/areas.yaml`)

Et område samler veiene som øves sammen og som vises som én rad i «Hvor står jeg?».

```yaml
- id: area-glycolysis # * begynner med area-
  name: { nb: Glykolysen, en: Glycolysis } # *
  moduleWeek: 13 # * moduluken området foreleses i (se «Moduluker i Øv» under)
  pathways: [glycolysis, anaerobic-glycolysis] # * veier med innhold (active eller drafted)
  review: { sources: [{ source: lecture-glycolysis, loc: 's. 16' }] } # *
```

- En vei står i høyst ett område. En vei med innhold som ikke står i noe område, får ingen genererte oppgaver, og `tests/quiz.test.ts` sier fra.
- En reaksjon som står i veier fra flere områder, hører til det området som står først i filen.
- Når en ny vei er skrevet, legges den inn her. Det er alt som trengs for at regulering, knutepunkter og kort lages for den. Hvert område skal ha minst fem spørsmål.
- **Rekkefølgen teller.** Områdene står i den rekkefølgen stoffet foreleses, og veiene i et område med hovedveien først. Kortene lages i den rekkefølgen: «Hvilket trinn er hastighetsbegrensende i …?» og «Hvilke trinn i … er irreversible?» spørres om den første veien et styrende trinn står i, så variantene av en vei ikke får hvert sitt kort. Glukose-alanin-syklusen bruker glukoneogenesens trinn, men står i et senere område, og glukoneogenesen beholder derfor kortet sitt. «Knutepunkter» nevner også den første veien («glukoneogenesen (og 4 beslektede veier)»).

Fire valgfrie felt retter på det som lages av innholdet. Teksten er biokjemisk innhold og står derfor her, ikke i koden:

```yaml
- id: area-glycogen
  # ...
  conditions: # hvordan betingelsen i «Hva skjer når» skrives for en regulator
    protein-kinase-a: aktiv proteinkinase A # ellers sto det bare «proteinkinase A»
  contested: # reguleringsrader der kildene er uenige
    - by: adp # regulatoren
      reaction: pfk1 # reaksjonen må ha en regulering med denne regulatoren
      note: >- # vises i tilbakemeldingen og på reguleringskortet
        ADP står som aktivator i lærebokfigurene, men ikke i foreleserens punktliste.
  cardNotes: # en linje nederst på baksiden av et kort
    - card: card:irreversible:gluconeogenesis # kortet må finnes og høre til området
      note: >-
        PEP-karboksykinase hører til omvei 1 sammen med pyruvatkarboksylase.
  omitCards: # kort som lages av innholdet, men som ikke skal stilles
    - card: card:irreversible:cholesterol-synthesis # kortet må ellers ha blitt laget i området
      reason: >- # hvorfor. Vises ikke i appen
        Forelesningen kaller bare to trinn irreversible.
```

- `contested` brukes når fasiten innholdet gir, ikke er entydig: forelesningens figurer og punktlister er uenige, eller reguleringen står bare i lærebøker. «Hva skjer når» godtar da også «påvirkes ikke». Begynn notatet med «Ikke fra forelesning» når det er tilfellet.
- `cardNotes` brukes når svaret innholdet gir, trenger en presisering fra forelesning eller eksamen. Kort-id-ene ser du i testen «tilleggene i områdefilen» eller ved å søke i `src/quiz/cards.ts` etter `card:`.
- `omitCards` brukes når innholdet kan svare på et spørsmål forelesningen ikke stiller: alle de irreversible trinnene i kolesterolsyntesen, i ureasyklusen og i fettsyresyntesen (der forelesningen bare kaller det første trinnet irreversibelt med ord), og «hvor i cellen» for enzymer og veier der forelesningen ikke oppgir kompartment (notatet på reaksjonen sier da «Ikke fra forelesning: kompartmentet …») eller der veien går mellom organer. Det brukes også for kort som er holdt tilbake til studenten har avgjort om de skal stilles (delreaksjonene i fettsyresyntasen, der alle tre har svaret «fettsyresyntase»). Hvert kort som utelates, står i en test, og en innføring som peker på et kort som ikke lenger lages, gir feil der. Er det innholdet som er galt, retter du innholdet i stedet.
- **Kofaktorer forelesningen ikke nevner.** Begynner `note` på en kofaktor med «Ikke fra forelesning», står «(ikke fra forelesning)» bak kofaktoren på kofaktorkortet og bak enzymet på vitaminkortet. Nevner ingen forelesning kofaktoren for noe enzym, lages det ikke noe vitaminkort. Et notat som bare har et tillegg lenger ut i teksten, merker ikke kortet. Trengs det en presisering der, skriver du en `cardNotes`-linje.

### Moduluker i Øv

Det finnes én kilde til hvilken moduluke noe hører til: `moduleWeek` på forelesningen i `review.sources`, og `moduleWeeks` på veien (se «Moduluker» over). «Øv» regner ikke ut noe eget.

| Hva                                   | Moduluken kommer fra                                                                                                                                                                                          |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kort om et trinn                      | reaksjonen: den første forelesningen i `review.sources` (ellers enzymets), og ukene trinnet arver fra en vei med `moduleWeeks`. Har alle veiene trinnet står i, `moduleWeeks`, gjelder veienes uke (se under) |
| Kort om en vei                        | veien                                                                                                                                                                                                         |
| Rad i «Hva skjer når»                 | reaksjonen raden gjelder. Oppgaven har den tidligste uken blant radene med fasit                                                                                                                              |
| Inngang eller utgang i «Knutepunkter» | den tidligste uken blant veiene som bruker trinnet. Med pensumvalg nevner fasiten bare veiene og enzymene som er i pensum                                                                                     |
| Kartquiz                              | veien (stoffer) eller reaksjonen (enzymer)                                                                                                                                                                    |
| Spørsmål («Forklar kort»)             | `moduleWeek` på spørsmålet, satt for hånd                                                                                                                                                                     |

- Hører noe til flere uker (hoveduken og `also`), teller den tidligste. Det er samme regel som «til og med» i ukevisningen: noe er med når en av ukene dets er dekket.
- **Støtteukene teller ikke.** Et transporttrinn er markert på kartet i moduluke 11, og PFK-1 i moduluke 12, men trinnene er forelest med veiene sine. «Øv» har derfor ingen oppgaver før moduluke 13.
- `moduleWeek` på området er navnet på uken i oversikten, og reserven for et trinn eller en vei der ingen kilde har moduluke. En test krever at veiene i området faktisk får den uken av kildene. Slår den feil, er det området eller kildene som må rettes.
- **Et trinn i en vei med egen moduluke øves ikke før veien.** Når hver vei et trinn står i, har `moduleWeeks`, følger oppgavene om trinnet veienes tidligste uke. «Øv» kan altså være strengere enn kartet, men aldri rausere. Trinn i β-oksidasjonen (`primary: 14`, `also: [15]`) øves fra moduluke 14. Fettsyresyntesen var eksempelet på dette så lenge den var et læreboktillegg med overstyring: acetyl-CoA-karboksylase og fettsyresyntasen var markert på kartet fra moduluke 14 (lysbildet i forelesningen om β-oksidasjon, s. 13), men ble øvd fra moduluke 15. Nå har den egen forelesning i moduluke 15, som står først i kildene, og kart og «Øv» er enige. Det lysbildet fra moduluke 14 viser (malonyl-CoA hemmer CPT-I), øves fortsatt med spørsmålet `q-malonyl-coa` i moduluke 14.
- `moduleWeek` på et spørsmål kan være senere enn området (et integrasjonsspørsmål), men aldri tidligere enn området eller enn den første forelesningen i spørsmålets `review.sources`. Hovedkilden står først, som ellers i innholdet.

**To valg, koblet sammen.** «Moduluke» på kartet og i banearket er en måte å se på kartet: én uke, «bare denne» eller «til og med», i adressen. «Pensum» i «Øv» er hvor langt du er kommet: «til og med moduluke N», lagret i nettleseren sammen med fremdriften, fordi det styrer hvilke kort som introduseres hver dag. De er derfor to valg, men de betyr det samme og kan føres over i hverandre (`src/quiz/weekLink.ts`):

- «Vis på kartet» ved pensumvalget åpner kartet med de samme ukene markert (`#/kart?moduluke=14&modus=tom`).
- Viser kartet noe annet enn «Øv» øver på, står det ved pensumvalget, med en knapp som tar over kartets valg («Øv til og med moduluke 14»). «Øv» har bare «til og med», så «bare moduluke 14» på kartet blir «til og med moduluke 14», og knappen sier det.
- Adressen i «Øv» får ikke ukevalget skrevet inn, siden oppgavene ikke følger det. Valget huskes, og står i adressen igjen på kartet og i banearket.
- Kartquizen følger pensumvalget i «Øv», ikke ukevalget på kartet. Viser kartet en annen moduluke, står det i quizruten, med en knapp som viser alle moduluker på kartet.

### Spørsmål (`content/questions/<navn>.yaml`)

```yaml
- id: q-f26bp-effector # * begynner med q-. Endres aldri: fremdriften henger på id-en
  area: area-glycolysis # * område-id
  moduleWeek: 13 # * kan avvike fra områdets uke (integrasjonsspørsmål)
  topic: Fruktose-2,6-bisfosfat # * kort tema over spørsmålet
  type: explain # * explain | list | compare | predict | hub
  points: 4 # * vekttall, hele eller halve
  askedRepeatedly: true # stilt flere ganger på eksamen
  examTopics: [glycolysis] # temaene fra content/exam/topics.yaml. [] = aldri spurt om
  origin: exam-paraphrased # * exam-paraphrased | lecture
  prompt: >- # * med egne ord, aldri ordrett fra en eksamensoppgave
    Forklar kort ...
  need: 2 # bare når oppgaven ber om et antall og listen har flere gyldige svar
  keywords: # * minst to som teller, i sensorveiledning-stil
    - 'Aktiverer fosfofruktokinase-1 (PFK-1), så glykolysen går raskere'
    - text: 'Finnes i brunt fettvev' # et stikkord som ikke står i forelesningene
      lecture: false
      note: 'Ikke fra forelesning: lysbildet nevner ikke hvilket vev.' # * når lecture er false
    - text: 'PFK-1 er det viktigste kontrollenzymet' # oppgaven spør ikke etter dette
      bonus: true
  notExpected: # bare det sensorveiledningene sier uttrykkelig at ikke kreves
    - 'Mekanismen bak hormonvirkningen'
  links: # det spørsmålet handler om. Alle id-ene må finnes
    pathways: []
    reactions: [pfk1, fbpase1]
    enzymes: []
    metabolites: [fructose-2-6-bisphosphate]
  review: # *
    sources: # * forelesningssidene stikkordene er kontrollert mot
      - { source: lecture-glycolysis, loc: 's. 17' }
```

- **Aldri ordrett.** Eksamensoppgaver brukes omskrevet. `origin: exam-paraphrased` sier at spørsmålet bygger på en eksamensoppgave, og `askedRepeatedly` at det er stilt flere ganger (se «Eksamensprofil» i [prosjektplanen](prosjekt.md)).
- **Hvert stikkord skal kunne spores** til en forelesningsside i `review.sources`, eller være merket `lecture: false` med et notat som begynner med «Ikke fra forelesning» og sier hvor det kommer fra.
- **Skriv «moduluke N».** «uke N» alene gir feil når innholdet lastes, i spørsmål, stikkord og notater.
- **`notExpected` er ikke en gjetning.** Feltet er for det en sensorveiledning uttrykkelig sier at ikke forventes. Ellers utelates det.
- `links.reactions` gir «Vis på kartet» etter fasiten for reaksjonene som er tegnet, og `links.pathways` gir lenker til banearket. Lenkene bestemmer også hvilke veier spørsmålet teller for i mestringen.
- Poengene studenten får, er andelen avkryssede stikkord ganget med `points`, rundet til nærmeste halve. Del derfor ikke ett poeng i mange små stikkord, og slå ikke flere poeng sammen i ett.
- **Et stikkord som teller, må være noe oppgaven spør etter.** Et fullgodt eksamenssvar skal gi full uttelling. Stikkord som hører med i et godt svar, men som oppgaven ikke ber om, får `bonus: true`: de vises under «I tillegg» og gir ikke trekk om de mangler.
- **`need`** brukes når oppgaven ber om et antall («beskriv to reaksjoner») og listen har flere gyldige svar. Da gir `need` avkryssede full uttelling. Skriv hvert stikkord slik at det er et helt svar (mekanismen sammen med eksempelet), ikke en del av ett.
- **`topic` vises først sammen med stikkordene**, og listen over alle spørsmålene viser bare nummer, område og vekttall. Temaet kan derfor gjerne være presist, men oppgaveteksten må ikke selv røpe et stikkord.

### Eksamensnivåene (`content/exam/depth.yaml`)

Hvert reaksjonstrinn i et område står på nøyaktig ett nivå. «Øv» på kartet følger nivået:

- `know`: kunne utenat. Trinnet får alle kortene, navnet skrives på kartet, og reguleringen øves.
- `recognise`: kjenne igjen. Trinnet får kortet «hva gjør enzymet?» og «finn på kartet», men navnet skrives ikke.
- `orient`: bare til orientering. Trinnet vises på kartet og øves ikke.

`metabolites` er stoffene som må kunnes utenat (uten feltet: hovedstoffene i trinnene under `know`), `enzymes` er enzymer fra andre temaers trinn som også øves her, og `demand` sier med egne ord hva eksamen krever. Legger du til en reaksjon, må den føres på et nivå: `tests/exam-depth.test.ts` stopper ellers. Vil du øve mer eller mindre på et trinn, flytt id-en.

### Eksamensøvingen (`content/exam/`)

Skjemaet står i `src/exam/schema.ts`, og lasteren (`src/exam/load.ts`) melder ukjente temaer, kilder og plassholdere. Reglene er de samme som for spørsmålene: skriv med egne ord, før kilden i `review.sources`, og tegn figurer på nytt.

- **Det første temaet i `topics` er hovedtemaet.** Det bestemmer hvor ofte oppgaven trekkes og hvilken del av pensum den teller for.
- `label` må ha like mange navn som figuren har tall (`EXAM_MARKS` i `src/exam/ui/ExamFigure.svelte`).
- `calculate` peker på en generator i `src/exam/generate.ts`. Tallene i oppgaven settes inn der `prompt` har plassholdere som `{dose}`.
- Et nytt sett legges til i `papers.yaml`. Vekttallene i `content/questions/sets.yaml` må da oppdateres, og testen sier fra.

### Det som lages av innholdet

| Del           | Laget av                                                                                         | Regel som hindrer feil                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------- | ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hva skjer når | `regulation` på reaksjonene                                                                      | Fasiten er det innføringene sier. Med pensumvalg stilles bare radene som er forelest til og med den moduluken. «Påvirkes ikke» påstås bare om et enzym som selv er regulert på samme måte, som ikke har regulatoren (eller motparten, f.eks. ADP for ATP) som regulator eller deltaker, som ingen tekst nevner sammen med den, og som ikke reguleres av et stoff i et trinn regulatoren styrer (ett ledd nedenfor). Hormoner, regulatorer som virker gjennom et mellomledd, og stoffer innholdet knytter til et hormon (glukose: «høyt blodsukker»), får aldri slike rader.                                                                                                                   |
| Knutepunkter  | `hub: true`, trinnene i veiene og `junctions`                                                    | Bare trinn som faktisk står i en vei, i den retningen veien kjører dem. Stoffet teller som hovedstoff (`role: main`), og som sidesubstrat (`role: co`) når det blir til et annet hovedstoff (`kind: main`): α-ketoglutarat ⇌ glutamat i transamineringene er én inngang og én utgang. Innganger, eller utganger, til nøyaktig de samme veiene er ett svar. Forgreninger til veier som bare er planlagt, vises, men teller ikke.                                                                                                                                                                                                                                                               |
| Kort          | reaksjoner, enzymer (`cofactors`, `subunits`, `isozymes`), `flags`, `reversible`, `compartments` | Et kort lages aldri når spørsmålet har mer enn ett svar i innholdet. Enten presiseres det (kompartment, reaksjonsnavn), eller så utelates det. Isoenzymer står på baksiden. «Irreversible trinn» spørres det bare om i veier med et hastighetsbegrensende eller forpliktende trinn, uten transporttrinn, og bare for den første veien trinnet står i (i områdenes rekkefølge). «Hvor foregår veien» svarer med stedet reaksjonene skjer, ikke membraner som bare krysses eller rom veien bare henter stoff fra. Regulering som bare gjelder ett isoenzym, står på egne linjer («Bare glukokinase (GK) – aktiveres av …»). «Brukes av» på et vitaminkort nevner bare enzymene som er i pensum. |
| Kartquiz      | layoutfilene til de aktive veiene                                                                | Bare det som er tegnet.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

Reglene står i `src/quiz/regulation.ts`, `hubs.ts` og `cards.ts`, og `tests/quiz.test.ts` kontrollerer dem mot alt som lages.

Reglene er med vilje strenge. Følgen er at «påvirkes ikke» sjelden er riktig svar i «Hva skjer når»: det påstås bare der innholdet gir grunnlag for det. Vil du ha flere slike rader, må reguleringen i `content/reactions/` si mer, ikke reglene mindre.

Navnene i `aliases` på en metabolitt teller i disse reglene. Glukose har «blodsukker» og «blodglukose» som alias, og derfor regnes «høyt blodsukker gir insulin» som en tekst om glukose.

## Gjennomgått eksempel: PFK-1

Trinn 3 i glykolysen, skrevet ut i alle filene det berører. Eksempelet viser formen. Det som faktisk gjelder, står i filene under `content/`.

**1. Metabolittene** (`content/metabolites.yaml`). Substrat og produkt er `main`. ATP og ADP er et par. Regulatorene må også finnes som metabolitter.

```yaml
- id: fructose-6-phosphate
  name: { nb: fruktose-6-fosfat, en: fructose 6-phosphate, abbr: F6P }
  kind: main
  carbons: 6
  review: { sources: [{ source: lecture-glycolysis, loc: 's. 16' }] }

- id: fructose-1-6-bisphosphate
  name:
    nb: fruktose-1,6-bisfosfat
    en: fructose 1,6-bisphosphate
    abbr: F1,6BP
  kind: main
  carbons: 6
  review: { sources: [{ source: lecture-glycolysis, loc: 's. 16' }] }

- { id: atp, name: { nb: ATP, en: ATP }, kind: currency, pairedWith: adp }
- { id: adp, name: { nb: ADP, en: ADP }, kind: currency, pairedWith: atp }
- { id: amp, name: { nb: AMP, en: AMP }, kind: regulator-only }
- { id: citrate, name: { nb: sitrat, en: citrate }, kind: main, carbons: 6 }

- id: fructose-2-6-bisphosphate
  name:
    nb: fruktose-2,6-bisfosfat
    en: fructose 2,6-bisphosphate
    abbr: F2,6BP
  kind: regulator-only
  review: { sources: [{ source: lecture-glycolysis, loc: 's. 16' }] }
```

Navnene med komma står i lang form, så de trenger ikke anførselstegn. Et hormon som står direkte i `regulation.by`, legges inn på samme måte med `kind: signal`.

**2. Enzymet** (`content/enzymes/glycolysis.yaml`). EC-nummer, gener og isoformer er utelatt fordi de ikke er slått opp.

```yaml
- id: pfk1-enzyme
  name: { nb: fosfofruktokinase-1, en: phosphofructokinase-1, abbr: PFK-1 }
  kind: enzyme
  review:
    sources: [{ source: lecture-glycolysis, loc: 's. 16' }]
```

**3. Reaksjonen** (`content/reactions/glycolysis.yaml`).

```yaml
- id: pfk1
  name:
    nb: fosforylering av fruktose-6-fosfat
    en: phosphorylation of fructose 6-phosphate
  enzyme: pfk1-enzyme
  compartment: cytosol
  participants:
    - { m: fructose-6-phosphate, side: in, role: main }
    - { m: atp, side: in, role: co }
    - { m: fructose-1-6-bisphosphate, side: out, role: main }
    - { m: adp, side: out, role: co }
  reversible: false
  core:
    oneLiner: >-
      Fruktose-6-fosfat får en fosfatgruppe til fra ATP. Trinnet er irreversibelt,
      og PFK-1 er det viktigste kontrollenzymet i glykolysen.
    mustKnow:
      - Bruker 1 ATP. Dette er den andre av de to ATP-investeringene.
      - Irreversibelt, og derfor ett av de tre regulerte trinnene.
      - >-
        Ikke forveksle produktet fruktose-1,6-bisfosfat med regulatoren
        fruktose-2,6-bisfosfat.
  regulation:
    - by: amp
      effect: activates
      mechanism: allosteric
      note: Mye AMP betyr at cellen har lite energi.
    - by: fructose-2-6-bisphosphate
      effect: activates
      mechanism: allosteric
      via: >-
        Hormonene virker på PFK-1 gjennom nivået av fruktose-2,6-bisfosfat. Insulin gir
        defosforylert PFK-2/FBPase-2, PFK-2-delen er aktiv, og nivået stiger. Glukagon gir
        fosforylering via proteinkinase A, FBPase-2-delen er aktiv, og nivået faller.
      note: Formidler hormonstyringen av glykolysen.
    - by: atp
      effect: inhibits
      mechanism: allosteric
      note: Mye ATP betyr at cellen har nok energi.
    - by: citrate
      effect: inhibits
      mechanism: allosteric
      note: Mye sitrat betyr at sitronsyresyklusen har nok substrat.
  review:
    sources:
      - { source: lecture-glycolysis, loc: 's. 16, 17, 31, 32 og 33' }
```

Sjekkene som kjøres på denne reaksjonen:

- Alle id-ene (`pfk1-enzyme`, `cytosol`, metabolittene, regulatorene, kilden) må finnes.
- ATP inn må motsvares av ADP ut, fordi de to er merket som par.
- 6 karbon inn og 6 ut, fordi begge hovedstoffene har `carbons`.

**4. Trinnet i veien** (`content/pathways.yaml`). Reaksjonen settes inn på riktig plass. Siden den er irreversibel, kan ingen vei bruke den med `dir: reverse`.

```yaml
steps:
  - { reaction: hexokinase, phase: Investeringsfasen }
  - { reaction: phosphoglucose-isomerase, phase: Investeringsfasen }
  - { reaction: pfk1, phase: Investeringsfasen }
  - ...
```

Sammenhengssjekken krever at hovedproduktet fra trinnet før (fruktose-6-fosfat) er hovedsubstrat her, og at fruktose-1,6-bisfosfat brukes av trinnet etter.

**5. Plasseringen** (`layout/glycolysis.yaml`). Begge stoffene står i `chain`, så reaksjonen trenger ingen egne koordinater. En innføring under `edges` trengs bare for å flytte enzymnavnet:

```yaml
chain: [glucose, glucose-6-phosphate, fructose-6-phosphate, fructose-1-6-bisphosphate, ...]
edges:
  pfk1: { side: left }
```

## Kontroll mot kilden

1. Åpne banearket for veien (`#/ark/<vei>`).
2. Sammenlign hver rad med forelesningen og læreboka: substrat, produkt, enzym, kofaktorer, reversibilitet, regulering og punktene under «må kunne». Strukturformlene (`structures/*.yaml`) og uthevingen (`structureChange`) kontrolleres for seg mot forelesningens figurer.
3. Rett det som er feil, i YAML-filen, og legg inn kilden med `loc`.
4. Kjør `npm run check`.

Testene fanger feil i struktur og tall: ukjente id-er, baklengs bruk av irreversible trinn, veier som ikke henger sammen, par og karbon som ikke går opp, og nettoregnskap som ikke stemmer. De fanger ikke feil i teksten, feil regulator eller feil klinikk. Det er derfor kontrollen er din.

## Ferdig-definisjon for en vei

En vei er ferdig når alt dette er på plass:

- [ ] Alle metabolitter, enzymer og reaksjoner er lagt inn, med `core.oneLiner` og `mustKnow` på hver reaksjon.
- [ ] Veien har alle trinn i riktig rekkefølge med `times`, og `status: active` (eller `drafted` så lenge den ikke er tegnet på kartet).
- [ ] `net` er skrevet for hånd og stemmer med utregningen.
- [ ] Det finnes en fasittest for utbyttet i `tests/`, med tall som er skrevet uavhengig av innholdsfilene.
- [ ] Reguleringen er lagt inn på de regulerte trinnene, med vev eller isoform der det ikke gjelder overalt.
- [ ] Veien har en layoutfil innenfor sitt reserverte område, og stubber til veiene den grener av til.
- [ ] `npm run check` er grønn, uten advarsler om manglende layout.
- [ ] Hver innføring har kilde, og en `review.note` om det som ikke står i kilden.

## Hva feilmeldingene betyr

| Kode                                       | Betydning                                                                                     |
| ------------------------------------------ | --------------------------------------------------------------------------------------------- |
| `yaml-syntax`                              | Filen er ikke gyldig YAML. Se linjenummeret.                                                  |
| `unknown-file`                             | Filen ligger et sted lasteren ikke kjenner.                                                   |
| `wrong-root`                               | Innholdsfilen er ikke en liste, eller layoutfilen er ikke ett objekt.                         |
| `schema`                                   | Et felt mangler, har feil type eller er feilstavet.                                           |
| `duplicate-id`                             | Samme id er brukt to ganger.                                                                  |
| `unknown-reference`                        | En id som nevnes, finnes ikke.                                                                |
| `unpaired-metabolite`                      | `pairedWith` peker ikke tilbake.                                                              |
| `reverse-irreversible`                     | Et trinn kjører en irreversibel reaksjon baklengs.                                            |
| `planned-has-steps`                        | En planlagt vei har trinn.                                                                    |
| `active-no-steps`                          | En vei med status `active` eller `drafted` har ingen trinn.                                   |
| `drafted-has-layout`                       | En vei med status `drafted` har en layoutfil. Sett `active` når veien skal tegnes.            |
| `no-main-participant`                      | En reaksjon i en vei med trinn mangler hovedstoff på den ene siden.                           |
| `continuity`                               | Et trinn bruker ikke noe hovedprodukt fra trinnet før, eller en `cycle` er ikke lukket.       |
| `conserved-pair`                           | Et par (for eksempel ATP/ADP) går ikke opp i en reaksjon.                                     |
| `carbon-balance`                           | Antall karbon inn og ut er ulikt.                                                             |
| `net-mismatch`                             | `net` stemmer ikke med trinnene, eller et hovedstoff mangler i `net`.                         |
| `highlight-not-participant`                | `structureChange.highlight` nevner et stoff som ikke er hovedstoff i reaksjonen.              |
| `highlight-no-structure`                   | Stoffet har ingen (gyldig) fil i `structures/`.                                               |
| `highlight-unknown-tag`                    | Taggen finnes ikke i strukturformelen til det stoffet.                                        |
| `highlight-no-origin`                      | `numbering: origin` på et trinn der et hovedstoff ikke har opphavsnumre i tegningen.          |
| `align-not-participant`                    | `structureChange.align` nevner et stoff som ikke er hovedstoff i reaksjonen.                  |
| `align-unknown-atom`                       | Atomet i `align` finnes ikke i strukturformelen, eller stoffet har ingen gyldig fil.          |
| `cofactor-no-structure`                    | `structures` på en kofaktor nevner en id uten gyldig fil i `structures/`.                     |
| `layout-structure-atom`                    | `structure.atom` på en node finnes ikke i strukturformelen til stoffet.                       |
| `layout-missing` (advarsel)                | En aktiv vei har ingen layoutfil og vises ikke på kartet.                                     |
| `layout-node-missing`                      | Et hovedstoff i veien har ingen node.                                                         |
| `layout-node-unused`, `layout-edge-unused` | Layouten har en node eller kant veien ikke bruker.                                            |
| `layout-node-duplicate`                    | En node er plassert to ganger.                                                                |
| `layout-node-unplaced`                     | En node kan ikke få en posisjon (mangler `at` eller `beside`, eller `beside` går i ring).     |
| `layout-file-name`                         | Layoutfilen heter noe annet enn veien den inneholder.                                         |
| `layout-edge-skipped` (advarsel)           | Et trinn tegnes ikke på kartet fordi et hovedstoff mangler node.                              |
| `layout-protein`                           | `protein` på et trinn som ikke sitter i en membran, eller `arcAt` på et vanlig enzymtrinn.    |
| `layout-cascade`                           | Et ledd i signalkaskaden mangler plass, eller kaskaden nevner noe som ikke er et ledd.        |
| `layout-pendant`                           | `pendantOf` peker på et trinn som ikke er tegnet, eller som ikke danner substratet.           |
| `layout-lead`                              | En ledestrek (`leads`) starter eller ender et ukjent sted, eller stoffet dannes ikke i veien. |
| `layout-shared`                            | Et trinn under `shared` er ikke et trinn i veien, eller ingen annen tegnet vei tegner det.    |
| `zone-within`                              | Et delområde (`within`) ligger ikke inne i området sitt, eller `partOf` peker feil.           |
| `driven-by`                                | `drivenBy` har samme rom i begge ender, eller stoffet står alt som deltaker.                  |
